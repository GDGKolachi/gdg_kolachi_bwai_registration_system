/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- raw SQL rows */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Admin } from '../entities/admin.entity';
import { Event } from '../entities/event.entity';
import { AdminRole } from '../common/enums/admin-role.enum';
import {
  ROLE_PRESETS,
  effectivePermissions,
  withImplied,
} from '../common/permissions';
import { CreateAdminUserDto, UpdateAdminUserDto } from './dto';

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/**
 * Admin accounts and their access rules: a role preset or custom
 * permissions, an optional event scope and expiry, and what each person has
 * done (scans, check-ins, notes, talent-pool recommendations).
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Admin) private readonly admins: Repository<Admin>,
    @InjectRepository(Event) private readonly events: Repository<Event>,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  async list() {
    const rows = await this.db.query(
      `SELECT a.id, a.email, a.name, a.role, a.permissions, a.event_ids, a.access_expires_at,
              a.access_note, a.created_at, a.last_login_at, cb.name AS created_by_name,
              (SELECT count(*)::int FROM activity_log l WHERE l.actor_id = a.id
                 AND l.kind = 'qr_action.scan' AND l.result = 'accepted') AS scans,
              (SELECT count(*)::int FROM activity_log l WHERE l.actor_id = a.id
                 AND l.kind = 'checkin.checked_in' AND l.result = 'accepted') AS checkins,
              (SELECT count(*)::int FROM attendee_notes n WHERE n.author_id = a.id) AS notes,
              (SELECT count(*)::int FROM pool_membership_history h WHERE h.decided_by = a.id
                 AND h.to_state = 'candidate') AS recommendations,
              (SELECT count(*)::int FROM pool_membership_history h WHERE h.decided_by = a.id) AS pool_decisions,
              GREATEST(
                (SELECT max(l.occurred_at) FROM activity_log l WHERE l.actor_id = a.id),
                (SELECT max(n.created_at) FROM attendee_notes n WHERE n.author_id = a.id),
                (SELECT max(h.decided_at) FROM pool_membership_history h WHERE h.decided_by = a.id)
              ) AS last_action_at
         FROM admins a LEFT JOIN admins cb ON cb.id = a.created_by
        ORDER BY a.created_at DESC`,
    );
    return rows.map((r) => ({
      ...r,
      custom_permissions: r.permissions !== null,
      permissions: effectivePermissions(r.role, r.permissions),
      event_ids: r.event_ids?.length ? r.event_ids : null,
    }));
  }

  /** The latest things this person did, newest first. */
  async activity(id: string, limit = 60) {
    await this.get(id);
    return this.db.query(
      `SELECT * FROM (
         SELECT l.id, l.occurred_at AS at, l.kind, l.result, l.reason,
                at.name AS attendee_name, l.attendee_id, e.title AS event_title,
                qa.name AS action_name, NULL::text AS detail
           FROM activity_log l
           JOIN attendees at ON at.id = l.attendee_id
           LEFT JOIN events e ON e.id = l.event_id
           LEFT JOIN qr_actions qa ON qa.id = l.action_id
          WHERE l.actor_id = $1
         UNION ALL
         SELECT n.id, n.created_at, 'note.written', 'info', NULL,
                at.name, n.attendee_id, e.title, NULL, left(n.body, 160)
           FROM attendee_notes n
           JOIN attendees at ON at.id = n.attendee_id
           LEFT JOIN events e ON e.id = n.event_id
          WHERE n.author_id = $1
         UNION ALL
         SELECT h.id, h.decided_at, 'pool.' || h.to_state, 'info', h.reason,
                at.name, h.attendee_id, NULL, tp.name, h.from_state
           FROM pool_membership_history h
           JOIN attendees at ON at.id = h.attendee_id
           JOIN talent_pools tp ON tp.id = h.pool_id
          WHERE h.decided_by = $1
       ) x ORDER BY at DESC LIMIT $2`,
      [id, Math.min(Math.max(limit, 1), 200)],
    );
  }

  private async get(id: string) {
    const user = await this.admins.findOne({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Locking every Super Admin out of the panel is unrecoverable without shell
   * access to the database, so the last one can't lose that role, expire or
   * be deleted.
   */
  private async assertNotLastSuperAdmin(user: Admin, action: string) {
    if (user.role !== AdminRole.SUPER_ADMIN) return;
    const count = await this.admins.count({
      where: { role: AdminRole.SUPER_ADMIN },
    });
    if (count <= 1) {
      throw new BadRequestException(
        `Cannot ${action} the last Super Admin. Make someone else a Super Admin first.`,
      );
    }
  }

  /** Stores null when the ticked permissions equal the role's preset. */
  private customPermissions(role: string, perms: string[] | null | undefined) {
    if (role === AdminRole.SUPER_ADMIN || perms == null) return null;
    const ticked = withImplied(perms);
    const preset = withImplied(ROLE_PRESETS[role as AdminRole] ?? []);
    return sameSet(ticked, preset) ? null : ticked;
  }

  private async eventScope(ids: string[] | null | undefined) {
    if (!ids || ids.length === 0) return null;
    const unique = [...new Set(ids)];
    const found = await this.events.count({ where: { id: In(unique) } });
    if (found !== unique.length) {
      throw new BadRequestException('One of the chosen events does not exist');
    }
    return unique;
  }

  private expiry(value: string | null | undefined): Date | null {
    if (!value) return null;
    const d = new Date(value);
    if (d.getTime() <= Date.now()) {
      throw new BadRequestException('Access expiry must be in the future');
    }
    return d;
  }

  /**
   * A hiring partner is someone outside the team reading attendee answers, so
   * the account must name its events and must end. Without a scope "every
   * event" would be the default, which is never what is meant here.
   */
  private assertHiringPartnerRules(
    role: string,
    eventIds: string[] | null,
    expiresAt: Date | null,
  ) {
    if ((role as AdminRole) !== AdminRole.HIRING_PARTNER) return;
    if (!eventIds || eventIds.length === 0) {
      throw new BadRequestException(
        'Choose at least one event for a hiring partner',
      );
    }
    if (!expiresAt) {
      throw new BadRequestException(
        'Set an access end date for a hiring partner',
      );
    }
  }

  async create(dto: CreateAdminUserDto, actingId: string) {
    const email = dto.email.trim().toLowerCase();
    if (await this.admins.findOne({ where: { email } })) {
      throw new BadRequestException(
        'An account with this email already exists',
      );
    }
    const role = dto.role ?? AdminRole.ORGANIZER;
    const eventIds = await this.eventScope(dto.event_ids);
    const expiresAt = this.expiry(dto.access_expires_at);
    this.assertHiringPartnerRules(role, eventIds, expiresAt);
    const saved = await this.admins.save(
      this.admins.create({
        email,
        name: dto.name.trim(),
        password_hash: await bcrypt.hash(dto.password, 10),
        role,
        permissions: this.customPermissions(role, dto.permissions),
        event_ids: eventIds,
        access_expires_at: expiresAt,
        access_note: dto.access_note?.trim() || null,
        created_by: actingId,
      }),
    );
    return this.view(saved);
  }

  async update(id: string, dto: UpdateAdminUserDto, actingId: string) {
    const user = await this.get(id);
    const self = id === actingId;
    const role = dto.role ?? user.role;

    if (dto.role && dto.role !== user.role) {
      if (self)
        throw new BadRequestException('You cannot change your own role');
      await this.assertNotLastSuperAdmin(user, 'change the role of');
      user.role = dto.role;
    }
    if (dto.permissions !== undefined || dto.role) {
      if (self && dto.permissions !== undefined) {
        throw new BadRequestException('You cannot change your own access');
      }
      user.permissions = this.customPermissions(
        role,
        dto.permissions !== undefined ? dto.permissions : user.permissions,
      );
    }
    if (dto.event_ids !== undefined) {
      if (self)
        throw new BadRequestException('You cannot limit your own events');
      user.event_ids = await this.eventScope(dto.event_ids);
    }
    if (dto.access_expires_at !== undefined) {
      if (self && dto.access_expires_at) {
        throw new BadRequestException(
          'You cannot set an expiry on your own account',
        );
      }
      if (dto.access_expires_at)
        await this.assertNotLastSuperAdmin(user, 'set an expiry on');
      user.access_expires_at = this.expiry(dto.access_expires_at);
    }
    this.assertHiringPartnerRules(
      user.role,
      user.event_ids,
      user.access_expires_at,
    );
    if (dto.access_note !== undefined)
      user.access_note = dto.access_note?.trim() || null;
    if (dto.name) user.name = dto.name.trim();
    if (dto.email) {
      const email = dto.email.trim().toLowerCase();
      const other = await this.admins.findOne({ where: { email } });
      if (other && other.id !== id) {
        throw new BadRequestException(
          'An account with this email already exists',
        );
      }
      user.email = email;
    }
    if (dto.password) user.password_hash = await bcrypt.hash(dto.password, 10);
    return this.view(await this.admins.save(user));
  }

  async remove(id: string, actingId: string) {
    if (id === actingId) {
      throw new BadRequestException('You cannot delete your own account.');
    }
    const user = await this.get(id);
    await this.assertNotLastSuperAdmin(user, 'delete');
    await this.admins.delete(id);
    return { deleted: true };
  }

  private view(a: Admin) {
    return {
      id: a.id,
      email: a.email,
      name: a.name,
      role: a.role,
      custom_permissions: a.permissions !== null,
      permissions: effectivePermissions(a.role, a.permissions),
      event_ids: a.event_ids?.length ? a.event_ids : null,
      access_expires_at: a.access_expires_at,
      access_note: a.access_note,
      created_at: a.created_at,
      last_login_at: a.last_login_at,
    };
  }
}

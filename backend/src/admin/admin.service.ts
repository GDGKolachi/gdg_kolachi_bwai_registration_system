import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Event } from '../entities/event.entity';
import { Registration } from '../entities/registration.entity';
import { ExceptionRequest } from '../entities/exception-request.entity';
import { Attendee } from '../entities/attendee.entity';
import { Admin } from '../entities/admin.entity';
import { EmailService } from '../email/email.service';
import { CreditRedemption } from '../entities/credit-redemption.entity';
import { CreditsService } from '../credits/credits.service';
import { ActivityService } from '../activity/activity.service';
import { myEventUrl } from '../me/me.util';
import {
  ACTIVITY_KIND,
  ACTIVITY_SOURCE,
  ActivitySource,
} from '../activity/activity.constants';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Event)
    private eventRepo: Repository<Event>,
    @InjectRepository(Registration)
    private registrationRepo: Repository<Registration>,
    @InjectRepository(ExceptionRequest)
    private exceptionRepo: Repository<ExceptionRequest>,
    @InjectRepository(Attendee)
    private attendeeRepo: Repository<Attendee>,
    @InjectRepository(Admin)
    private adminRepo: Repository<Admin>,
    private emailService: EmailService,
    private creditsService: CreditsService,
    private activity: ActivityService,
  ) {}

  /** Admin-panel actor fields for an activity entry; 'system' when no admin is known. */
  private adminActor(adminId?: string | null) {
    return adminId
      ? { actorType: 'admin' as const, actorId: adminId }
      : { actorType: 'system' as const, actorId: null };
  }

  /**
   * Soft-deleted registrations are excluded from every count, list, export and
   * check-in surface. `IsNull()` on deleted_at is the filter throughout.
   */
  async softDeleteRegistration(registrationId: string, adminId: string) {
    const registration = await this.registrationRepo.findOne({ where: { id: registrationId } });
    if (!registration) throw new NotFoundException('Registration not found');
    if (registration.deleted_at) {
      throw new BadRequestException('This registration is already deleted.');
    }
    registration.deleted_at = new Date();
    registration.deleted_by = adminId ?? null;
    await this.registrationRepo.save(registration);
    await this.activity.record({
      attendeeId: registration.attendee_id,
      eventId: registration.event_id,
      registrationId: registration.id,
      kind: ACTIVITY_KIND.REGISTRATION_DELETED,
      source: ACTIVITY_SOURCE.ADMIN_PANEL,
      ...this.adminActor(adminId),
    });
    return { deleted: true };
  }

  async restoreRegistration(registrationId: string, adminId?: string) {
    const registration = await this.registrationRepo.findOne({ where: { id: registrationId } });
    if (!registration) throw new NotFoundException('Registration not found');
    if (!registration.deleted_at) {
      throw new BadRequestException('This registration is not deleted.');
    }

    // The seat was released on delete, so it may have been taken since.
    const event = await this.eventRepo.findOne({ where: { id: registration.event_id } });
    if (event) {
      const live = await this.registrationRepo.count({
        where: { event_id: registration.event_id, deleted_at: IsNull() },
      });
      if (live >= event.max_capacity) {
        throw new BadRequestException(
          `Cannot restore — ${event.title} is now at full capacity (${event.max_capacity}).`,
        );
      }
    }

    registration.deleted_at = null;
    registration.deleted_by = null;
    await this.registrationRepo.save(registration);
    await this.activity.record({
      attendeeId: registration.attendee_id,
      eventId: registration.event_id,
      registrationId: registration.id,
      kind: ACTIVITY_KIND.REGISTRATION_RESTORED,
      source: ACTIVITY_SOURCE.ADMIN_PANEL,
      ...this.adminActor(adminId),
    });
    return { restored: true };
  }

  async getStats() {
    const events = await this.eventRepo.find({ relations: ['event_type'] });
    const totalRegistrations = await this.registrationRepo.count({ where: { deleted_at: IsNull() } });
    const pendingExceptions = await this.exceptionRepo.count({ where: { status: 'pending' } });
    const checkedIn = await this.registrationRepo.count({
      where: { checked_in: true, deleted_at: IsNull() },
    });

    const eventStats: Array<{ id: string; title: string; event_type?: string; status: string; maxCapacity: number; registeredCount: number; checkedInCount: number }> = [];
    for (const e of events) {
      const registeredCount = await this.registrationRepo.count({
        where: { event_id: e.id, deleted_at: IsNull() },
      });
      const checkedInCount = await this.registrationRepo.count({
        where: { event_id: e.id, checked_in: true, deleted_at: IsNull() },
      });
      eventStats.push({
        id: e.id,
        title: e.title,
        event_type: e.event_type?.name,
        status: e.status,
        maxCapacity: e.max_capacity,
        registeredCount,
        checkedInCount,
      });
    }

    return {
      totalEvents: events.length,
      totalRegistrations,
      pendingExceptions,
      checkedIn,
      events: eventStats,
      // backwards-compat alias for any frontend still using the old key
      totalWorkshops: events.length,
      workshops: eventStats,
    };
  }

  async getRegistrations(
    eventId: string,
    filters: {
      name?: string;
      email?: string;
      phone?: string;
      cnic?: string;
      status?: string;
      best_describes_you?: string;
      gender?: string;
      university_org?: string;
      domain?: string;
      role_bucket?: string;
      ambassador?: string;
      registration_mode?: string;
      include_deleted?: boolean;
      checked_in?: boolean;
      acknowledged?: boolean;
      credits?: string;
      date_from?: string;
      date_to?: string;
      sort_by?: string;
      sort_order?: 'ASC' | 'DESC';
      page?: number;
      limit?: number;
    },
  ) {
    const qb = this.registrationRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.attendee', 'a')
      .where('r.event_id = :eventId', { eventId });

    // Soft-deleted rows are hidden unless the admin explicitly asks to see them
    // (the "Show deleted" toggle), which is how they get restored.
    if (!filters.include_deleted) qb.andWhere('r.deleted_at IS NULL');

    if (filters.name) qb.andWhere('LOWER(a.name) LIKE :name', { name: `%${filters.name.toLowerCase()}%` });
    if (filters.email) qb.andWhere('LOWER(a.email) LIKE :email', { email: `%${filters.email.toLowerCase()}%` });
    if (filters.phone) qb.andWhere('LOWER(a.phone) LIKE :phone', { phone: `%${filters.phone.toLowerCase()}%` });
    if (filters.cnic) qb.andWhere('LOWER(a.cnic) LIKE :cnic', { cnic: `%${filters.cnic.toLowerCase()}%` });

    if (filters.status) {
      const statuses = filters.status.split(',').map(s => s.trim()).filter(Boolean);
      if (statuses.length === 1) qb.andWhere('r.status = :status', { status: statuses[0] });
      else if (statuses.length > 1) qb.andWhere('r.status IN (:...statuses)', { statuses });
    }

    if (filters.best_describes_you) {
      const profiles = filters.best_describes_you.split(',').map(s => s.trim()).filter(Boolean);
      if (profiles.length === 1) qb.andWhere('a.best_describes_you = :bdy', { bdy: profiles[0] });
      else if (profiles.length > 1) qb.andWhere('a.best_describes_you IN (:...profiles)', { profiles });
    }

    if (filters.gender) {
      const genders = filters.gender.split(',').map(s => s.trim()).filter(Boolean);
      if (genders.length === 1) qb.andWhere('a.gender = :gender', { gender: genders[0] });
      else if (genders.length > 1) qb.andWhere('a.gender IN (:...genders)', { genders });
    }

    if (filters.university_org) {
      qb.andWhere('LOWER(a.university_org) LIKE :uorg', { uorg: `%${filters.university_org.toLowerCase()}%` });
    }

    if (filters.domain) {
      const domains = filters.domain.split(',').map(s => s.trim()).filter(Boolean);
      if (domains.length === 1) qb.andWhere('r.domain = :domain', { domain: domains[0] });
      else if (domains.length > 1) qb.andWhere('r.domain IN (:...domains)', { domains });
    }

    if (filters.role_bucket) {
      const buckets = filters.role_bucket.split(',').map(s => s.trim()).filter(Boolean);
      if (buckets.length === 1) qb.andWhere('r.role_bucket = :bucket', { bucket: buckets[0] });
      else if (buckets.length > 1) qb.andWhere('r.role_bucket IN (:...buckets)', { buckets });
    }

    if (filters.ambassador) {
      const ambassadors = filters.ambassador.split(',').map(s => s.trim()).filter(Boolean);
      if (ambassadors.length === 1) qb.andWhere('r.ambassador = :ambassador', { ambassador: ambassadors[0] });
      else if (ambassadors.length > 1) qb.andWhere('r.ambassador IN (:...ambassadors)', { ambassadors });
    }

    if (filters.registration_mode) {
      const modes = filters.registration_mode.split(',').map(s => s.trim()).filter(Boolean);
      if (modes.length === 1) qb.andWhere('r.registration_mode = :mode', { mode: modes[0] });
      else if (modes.length > 1) qb.andWhere('r.registration_mode IN (:...modes)', { modes });
    }

    if (filters.checked_in !== undefined) qb.andWhere('r.checked_in = :checkedIn', { checkedIn: filters.checked_in });
    if (filters.acknowledged !== undefined) qb.andWhere('r.acknowledged = :acknowledged', { acknowledged: filters.acknowledged });
    // Credits email / redemption filter (docs/cloud-credits.md). 'not_redeemed'
    // includes registrations that have no credits row at all.
    if (
      filters.credits === 'redeemed' ||
      filters.credits === 'not_redeemed' ||
      filters.credits === 'failed'
    ) {
      qb.leftJoin(CreditRedemption, 'cr', 'cr.registration_id = r.id');
      if (filters.credits === 'redeemed')
        qb.andWhere('cr.redeemed_at IS NOT NULL');
      else if (filters.credits === 'not_redeemed')
        qb.andWhere('cr.redeemed_at IS NULL');
      else qb.andWhere("cr.email_status = 'failed'");
    }
    if (filters.date_from) qb.andWhere('r.registered_at >= :dateFrom', { dateFrom: filters.date_from });
    if (filters.date_to) qb.andWhere('r.registered_at <= :dateTo', { dateTo: `${filters.date_to}T23:59:59.999` });

    const sortOrder = filters.sort_order === 'ASC' ? 'ASC' : 'DESC';
    const sortBy = filters.sort_by === 'registered_at' ? 'r.registered_at' : 'r.registered_at';

    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const total = await qb.getCount();
    const data = await qb
      .orderBy(sortBy, sortOrder)
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    // Attach team info for this page in one batched query. Registration has no
    // inverse relation to TeamMember, so this is joined by hand rather than
    // adding a circular entity relation just for the admin viewer column.
    const teamByRegistration = await this.getTeamsForRegistrations(data.map((r) => r.id));
    const creditsByRegistration = await this.getCreditsForRegistrations(
      data.map((r) => r.id),
    );

    return {
      data: data.map((r) => ({
        ...r,
        team: teamByRegistration.get(r.id) ?? null,
        credits: creditsByRegistration.get(r.id) ?? null,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /** Credits email status and redemption for one page of registrations (null when no row). */
  private async getCreditsForRegistrations(registrationIds: string[]) {
    const byRegistration = new Map<
      string,
      {
        email_status: string;
        redeemed_at: Date | null;
        redeemed_via: string | null;
      }
    >();
    if (registrationIds.length === 0) return byRegistration;
    const rows: Array<{
      registration_id: string;
      email_status: string;
      redeemed_at: Date | null;
      redeemed_via: string | null;
    }> = await this.registrationRepo.manager.query(
      `SELECT registration_id, email_status, redeemed_at, redeemed_via
         FROM credit_redemptions WHERE registration_id = ANY($1::uuid[])`,
      [registrationIds],
    );
    for (const row of rows) {
      byRegistration.set(row.registration_id, {
        email_status: row.email_status,
        redeemed_at: row.redeemed_at,
        redeemed_via: row.redeemed_via,
      });
    }
    return byRegistration;
  }

  private async getTeamsForRegistrations(registrationIds: string[]) {
    const byRegistration = new Map<
      string,
      { id: string; team_number: number; name: string | null; origin: string }
    >();
    if (registrationIds.length === 0) return byRegistration;

    const rows = await this.registrationRepo.manager
      .createQueryBuilder()
      .select([
        'tm.registration_id AS registration_id',
        't.id AS id',
        't.team_number AS team_number',
        't.name AS name',
        't.origin AS origin',
      ])
      .from('team_members', 'tm')
      .innerJoin('teams', 't', 't.id = tm.team_id')
      .where('tm.registration_id IN (:...registrationIds)', { registrationIds })
      .getRawMany();

    for (const row of rows) {
      byRegistration.set(row.registration_id, {
        id: row.id,
        team_number: row.team_number,
        name: row.name,
        origin: row.origin,
      });
    }
    return byRegistration;
  }

  async getAmbassadors(eventId: string): Promise<string[]> {
    const qb = this.registrationRepo
      .createQueryBuilder('r')
      .select('DISTINCT r.ambassador', 'ambassador')
      .where('r.ambassador IS NOT NULL')
      .andWhere("TRIM(r.ambassador) <> ''");
    if (eventId) qb.andWhere('r.event_id = :eventId', { eventId });
    const rows = await qb.orderBy('r.ambassador', 'ASC').getRawMany();
    return rows.map((row) => row.ambassador).filter(Boolean);
  }

  async lockAcknowledgements(eventId: string, adminId?: string) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    event.acknowledgement_locked = true;
    await this.eventRepo.save(event);

    // Only registrations expiring now get an activity entry; a second lock
    // must not log them again.
    const newlyExpired = await this.registrationRepo.find({
      select: { id: true },
      where: {
        event_id: eventId,
        status: 'shortlisted',
        acknowledged: false,
        acknowledgement_expired: false,
      },
    });

    const result = await this.registrationRepo
      .createQueryBuilder()
      .update()
      .set({ acknowledgement_expired: true })
      .where('event_id = :eventId', { eventId })
      .andWhere('status = :status', { status: 'shortlisted' })
      .andWhere('acknowledged = false')
      .execute();

    await this.activity.recordForRegistrations(
      newlyExpired.map((r) => r.id),
      {
        kind: ACTIVITY_KIND.REGISTRATION_ACKNOWLEDGEMENT_EXPIRED,
        source: ACTIVITY_SOURCE.ADMIN_PANEL,
        metadata: { cause: 'event_locked' },
        ...this.adminActor(adminId),
      },
    );

    return { locked: true, expired_count: result.affected || 0 };
  }

  async unlockAcknowledgements(eventId: string) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    event.acknowledgement_locked = false;
    event.acknowledgement_deadline = null;
    await this.eventRepo.save(event);

    return { locked: false };
  }

  private static readonly VALID_TRANSITIONS: Record<string, string[]> = {
    pending: ['shortlisted', 'confirmed', 'rejected'],
    shortlisted: ['confirmed', 'rejected'],
    confirmed: ['attended', 'shortlisted', 'rejected'],
    rejected: ['pending'],
    attended: [],
  };

  /** Logs a status change already saved on the registration. */
  private async recordStatusChange(
    registration: Registration,
    from: string,
    adminId?: string | null,
    source: ActivitySource = ACTIVITY_SOURCE.ADMIN_PANEL,
  ) {
    if (from === registration.status) return;
    await this.activity.record({
      attendeeId: registration.attendee_id,
      eventId: registration.event_id,
      registrationId: registration.id,
      kind: ACTIVITY_KIND.REGISTRATION_STATUS_CHANGED,
      source,
      metadata: { from, to: registration.status },
      ...this.adminActor(adminId),
    });
  }

  async updateRegistrationStatus(
    registrationId: string,
    newStatus: string,
    adminId?: string,
  ) {
    const registration = await this.registrationRepo.findOne({
      where: { id: registrationId },
      relations: ['attendee', 'event'],
    });
    if (!registration) throw new NotFoundException('Registration not found');

    const validStatuses = ['pending', 'confirmed', 'shortlisted', 'rejected', 'attended'];
    if (!validStatuses.includes(newStatus)) throw new BadRequestException(`Invalid status: "${newStatus}"`);

    const allowed = AdminService.VALID_TRANSITIONS[registration.status] || [];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException(
        `Cannot transition from "${registration.status}" to "${newStatus}". Allowed: ${allowed.join(', ') || 'none (terminal state)'}`,
      );
    }

    const previousStatus = registration.status;
    registration.status = newStatus;

    if (newStatus === 'shortlisted') {
      registration.acknowledged = false;
      const qrData = JSON.stringify({
        registrationId: registration.id,
        name: registration.attendee.name,
        email: registration.attendee.email,
        phone: registration.attendee.phone,
        cnic: registration.attendee.cnic,
      });
      registration.qr_code_data = qrData;
      await this.registrationRepo.save(registration);
      await this.recordStatusChange(registration, previousStatus, adminId);

      await this.emailService.sendShortlistedEmail(
        registration.attendee.email,
        registration.attendee.name,
        registration.event,
        registration.id,
        qrData,
        await this.profileSetupUrl(registration.attendee_id),
      );
    } else if (newStatus === 'attended') {
      const wasCheckedIn = registration.checked_in;
      registration.checked_in = true;
      registration.checked_in_at = new Date();
      await this.registrationRepo.save(registration);
      await this.recordStatusChange(registration, previousStatus, adminId);
      await this.activity.record({
        attendeeId: registration.attendee_id,
        eventId: registration.event_id,
        registrationId: registration.id,
        kind: ACTIVITY_KIND.CHECKIN_CHECKED_IN,
        result: wasCheckedIn ? 'duplicate' : 'accepted',
        source: ACTIVITY_SOURCE.ADMIN_PANEL,
        metadata: { via: 'status_change' },
        ...this.adminActor(adminId),
      });
    } else {
      await this.registrationRepo.save(registration);
      await this.recordStatusChange(registration, previousStatus, adminId);
    }

    return registration;
  }

  /**
   * The approval email's "set up your password" link: the attendee's profile
   * link, only while they have no password. Approval is the one way into a
   * profile for a new attendee (there is no sign-up or emailed sign-in link).
   */
  private async profileSetupUrl(attendeeId: string): Promise<string | null> {
    const rows: Array<{ has_password: boolean }> =
      await this.attendeeRepo.query(
        `SELECT password_hash IS NOT NULL AS has_password FROM attendees WHERE id = $1`,
        [attendeeId],
      );
    return rows[0] && !rows[0].has_password ? myEventUrl(attendeeId) : null;
  }

  // Send a reminder email (entry pass + event instructions + admin's custom message)
  // to a batch of registrations. Only shortlisted/confirmed registrations are eligible —
  // anything else is reported back as a failure so the admin can see what was skipped.
  async sendReminder(registrationIds: string[], customMessage: string) {
    if (!Array.isArray(registrationIds) || registrationIds.length === 0) {
      throw new BadRequestException('At least one registration ID is required');
    }

    const ELIGIBLE = new Set(['shortlisted', 'confirmed']);
    const eligible: Array<{
      email: string;
      name: string;
      event: any;
      registrationId: string;
      qrData: string;
    }> = [];
    const failed: { id: string; error: string }[] = [];

    for (const id of registrationIds) {
      const registration = await this.registrationRepo.findOne({
        where: { id },
        relations: ['attendee', 'event'],
      });
      if (!registration) {
        failed.push({ id, error: 'Registration not found' });
        continue;
      }
      if (!ELIGIBLE.has(registration.status)) {
        failed.push({
          id,
          error: `Reminder only available for shortlisted/confirmed (was "${registration.status}")`,
        });
        continue;
      }

      let qrData = registration.qr_code_data;
      if (!qrData && !registration.event.is_online) {
        qrData = JSON.stringify({
          registrationId: registration.id,
          name: registration.attendee.name,
          email: registration.attendee.email,
          phone: registration.attendee.phone,
          cnic: registration.attendee.cnic,
        });
        registration.qr_code_data = qrData;
        await this.registrationRepo.save(registration);
      }

      eligible.push({
        email: registration.attendee.email,
        name: registration.attendee.name,
        event: registration.event,
        registrationId: registration.id,
        qrData: qrData || '',
      });
    }

    if (eligible.length === 0) {
      return { sent: 0, failed };
    }

    const result = await this.emailService.sendReminderBatch(eligible, customMessage);
    return { sent: result.sent, failed };
  }

  /**
   * Send the WhatsApp group invite and nothing else.
   *
   * The link is checked against WhatsApp's own invite host before a single
   * email goes out. A blast is exactly the wrong place to discover that the
   * wrong thing was pasted into the box, and a group link cannot be recalled
   * once it is in an inbox.
   *
   * Recipients are limited to people who actually have a place — shortlisted or
   * confirmed, the same rule the reminder uses. The group is for participants,
   * so a rejected applicant receiving the invite is a leak, not a courtesy.
   */
  /**
   * Post-event email (feedback form + optional community link) for one event.
   *
   * Audience: everyone who checked in (default), or the selected
   * registrations. People who already received it are skipped unless
   * `resend` is set, so the send can be repeated after a partial failure.
   * `dryRun` only counts; `testEmail` sends a single copy to that address
   * and marks nobody.
   */
  async sendPostEventEmail(
    eventId: string,
    opts: {
      feedbackUrl?: string;
      communityUrl?: string;
      communityLabel?: string;
      communityText?: string;
      message?: string;
      audience?: string;
      ids?: string[];
      resend?: boolean;
      dryRun?: boolean;
      testEmail?: string;
    },
  ) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    const httpsUrl = (value: string | undefined, what: string, required: boolean) => {
      const raw = (value || '').trim();
      if (!raw) {
        if (required) throw new BadRequestException(`${what} is required.`);
        return null;
      }
      let parsed: URL;
      try {
        parsed = new URL(raw);
      } catch {
        throw new BadRequestException(`${what} is not a valid link. Paste the full URL, starting with https://`);
      }
      if (parsed.protocol !== 'https:') {
        throw new BadRequestException(`${what} must start with https://`);
      }
      return parsed.toString();
    };
    const feedbackUrl = httpsUrl(opts.feedbackUrl, 'The feedback form link', !opts.dryRun)!;
    const communityUrl = httpsUrl(opts.communityUrl, 'The community link', false);
    const links = {
      feedbackUrl,
      communityUrl,
      communityLabel: (opts.communityLabel || '').trim().slice(0, 80) || null,
      communityText: (opts.communityText || '').trim().slice(0, 300) || null,
    };
    const message = (opts.message || '').trim().slice(0, 1000);
    const eventForEmail = { title: event.title, email_theme: event.email_theme };

    const testEmail = (opts.testEmail || '').trim();
    if (testEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
        throw new BadRequestException('The test address is not a valid email.');
      }
      const result = await this.emailService.sendPostEventBatch(
        [{ email: testEmail, name: 'Test Attendee', registrationId: 'test' }],
        eventForEmail,
        links,
        message,
      );
      return { test: true, sent: result.sentIds.length, failed: result.failed };
    }

    const selected = opts.audience === 'selected';
    if (selected && (!Array.isArray(opts.ids) || opts.ids.length === 0)) {
      throw new BadRequestException('Select at least one registration, or send to everyone who checked in.');
    }
    const qb = this.registrationRepo
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.attendee', 'a')
      .where('r.event_id = :eventId', { eventId })
      .andWhere('r.deleted_at IS NULL');
    if (selected) {
      qb.andWhere('r.id IN (:...ids)', { ids: opts.ids }).andWhere(
        "r.status IN ('shortlisted', 'confirmed', 'attended')",
      );
    } else {
      qb.andWhere("(r.checked_in = true OR r.status = 'attended')");
    }
    const matching = await qb.getMany();
    const alreadySent = matching.filter((r) => r.post_event_email_sent_at).length;
    const targets = opts.resend ? matching : matching.filter((r) => !r.post_event_email_sent_at);

    if (opts.dryRun) {
      return {
        dry_run: true,
        matching: matching.length,
        already_sent: alreadySent,
        recipients: targets.length,
      };
    }
    if (targets.length === 0) {
      return { sent: 0, failed: 0, already_sent: alreadySent };
    }

    const result = await this.emailService.sendPostEventBatch(
      targets.map((r) => ({ email: r.attendee.email, name: r.attendee.name, registrationId: r.id })),
      eventForEmail,
      links,
      message,
    );
    if (result.sentIds.length) {
      await this.registrationRepo
        .createQueryBuilder()
        .update(Registration)
        .set({ post_event_email_sent_at: () => 'now()' })
        .whereInIds(result.sentIds)
        .execute();
    }
    return { sent: result.sentIds.length, failed: result.failed, already_sent: alreadySent };
  }

  async sendWhatsappGroup(
    registrationIds: string[],
    opts: { groupUrl: string; message?: string },
  ) {
    if (!Array.isArray(registrationIds) || registrationIds.length === 0) {
      throw new BadRequestException('At least one registration ID is required');
    }

    const groupUrl = (opts.groupUrl || '').trim();
    if (!groupUrl) throw new BadRequestException('A WhatsApp group link is required.');

    let parsed: URL;
    try {
      parsed = new URL(groupUrl);
    } catch {
      throw new BadRequestException('That is not a valid link. Paste the full URL, starting with https://');
    }
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'chat.whatsapp.com') {
      throw new BadRequestException(
        'That does not look like a WhatsApp group invite. It should start with https://chat.whatsapp.com/ — open the group, tap Invite via link, and copy it.',
      );
    }

    const ELIGIBLE = new Set(['shortlisted', 'confirmed']);
    const eligible: Array<{ email: string; name: string; event: { title: string; email_theme?: string | null } }> = [];
    const failed: { id: string; error: string }[] = [];

    for (const id of registrationIds) {
      const registration = await this.registrationRepo.findOne({
        where: { id },
        relations: ['attendee', 'event'],
      });
      if (!registration) {
        failed.push({ id, error: 'Registration not found' });
        continue;
      }
      if (registration.deleted_at) {
        failed.push({ id, error: 'Registration is deleted' });
        continue;
      }
      if (!ELIGIBLE.has(registration.status)) {
        failed.push({
          id,
          error: `The group link only goes to shortlisted/confirmed participants (was "${registration.status}")`,
        });
        continue;
      }

      eligible.push({
        email: registration.attendee.email,
        name: registration.attendee.name,
        event: { title: registration.event.title, email_theme: registration.event.email_theme },
      });
    }

    if (eligible.length === 0) {
      return { sent: 0, failed };
    }

    const result = await this.emailService.sendWhatsappGroupBatch(
      eligible,
      groupUrl,
      opts.message || '',
    );

    for (const email of result.failedEmails || []) {
      failed.push({ id: email, error: 'Email failed to send' });
    }

    return { sent: result.sent, failed };
  }

  /**
   * Tell shortlisted people who never confirmed that their window closed and the
   * spot is gone. Distinct from a rejection: these were selected, and the email
   * has to say so — being dropped for silence reads very differently from not
   * being picked.
   *
   * Eligible are the unacknowledged who are either still shortlisted, or already
   * flagged expired by a previous run. That second case is what makes this
   * re-runnable: with `alsoReject` on, the first run leaves them 'rejected', and
   * without it a failed send could otherwise never be retried.
   *
   * The flags are written before the email goes out — releasing the seat is the
   * admin's decision, not the mail server's — and any address that failed comes
   * back by name so it can be chased.
   */
  async sendAcknowledgementExpired(
    registrationIds: string[],
    opts: { message?: string; alsoReject?: boolean; adminId?: string },
  ) {
    if (!Array.isArray(registrationIds) || registrationIds.length === 0) {
      throw new BadRequestException('At least one registration ID is required');
    }

    const alsoReject = opts.alsoReject ?? false;
    const recipients: Array<{
      email: string;
      name: string;
      event: any;
      deadline: Date | null;
    }> = [];
    const failed: { id: string; error: string }[] = [];
    let expired = 0;
    let statusUpdated = 0;

    for (const id of registrationIds) {
      const registration = await this.registrationRepo.findOne({
        where: { id },
        relations: ['attendee', 'event'],
      });
      if (!registration) {
        failed.push({ id, error: 'Registration not found' });
        continue;
      }
      if (registration.deleted_at) {
        failed.push({ id, error: 'Registration is deleted' });
        continue;
      }
      if (registration.acknowledged) {
        failed.push({ id, error: 'Already confirmed their spot — skipped' });
        continue;
      }
      if (registration.status !== 'shortlisted' && !registration.acknowledgement_expired) {
        failed.push({
          id,
          error: `Only unconfirmed shortlisted registrations expire (was "${registration.status}")`,
        });
        continue;
      }

      const newlyExpired = !registration.acknowledgement_expired;
      if (newlyExpired) {
        registration.acknowledgement_expired = true;
        expired++;
      }

      const previousStatus = registration.status;
      if (alsoReject && registration.status === 'shortlisted') {
        registration.status = 'rejected';
        statusUpdated++;
      }
      await this.registrationRepo.save(registration);

      if (newlyExpired) {
        await this.activity.record({
          attendeeId: registration.attendee_id,
          eventId: registration.event_id,
          registrationId: registration.id,
          kind: ACTIVITY_KIND.REGISTRATION_ACKNOWLEDGEMENT_EXPIRED,
          source: ACTIVITY_SOURCE.ADMIN_PANEL,
          metadata: { cause: 'admin_expired' },
          ...this.adminActor(opts.adminId),
        });
      }
      await this.recordStatusChange(registration, previousStatus, opts.adminId);

      recipients.push({
        email: registration.attendee.email,
        name: registration.attendee.name,
        event: registration.event,
        deadline: registration.event?.acknowledgement_deadline ?? null,
      });
    }

    if (recipients.length === 0) {
      return { sent: 0, expired, statusUpdated, failed };
    }

    const result = await this.emailService.sendAcknowledgementExpiredBatch(
      recipients,
      opts.message || '',
    );

    for (const email of result.failedEmails || []) {
      failed.push({ id: email, error: 'Marked expired, but the email failed to send' });
    }

    return { sent: result.sent, expired, statusUpdated, failed };
  }

  async sendRejection(
    registrationIds: string[],
    alsoReject: boolean,
    customMessage = '',
    adminId?: string,
  ) {
    if (!Array.isArray(registrationIds) || registrationIds.length === 0) {
      throw new BadRequestException('At least one registration ID is required');
    }

    const eligible: Array<{ email: string; name: string; event: { title: string; email_theme?: string | null } }> = [];
    const failed: { id: string; error: string }[] = [];
    const statusUpdated: string[] = [];

    for (const id of registrationIds) {
      const registration = await this.registrationRepo.findOne({
        where: { id },
        relations: ['attendee', 'event'],
      });
      if (!registration) {
        failed.push({ id, error: 'Registration not found' });
        continue;
      }

      if (alsoReject && registration.status !== 'rejected') {
        const allowed = AdminService.VALID_TRANSITIONS[registration.status] || [];
        if (!allowed.includes('rejected')) {
          failed.push({ id, error: `Cannot reject from "${registration.status}"` });
          continue;
        }
        const previousStatus = registration.status;
        registration.status = 'rejected';
        await this.registrationRepo.save(registration);
        await this.recordStatusChange(registration, previousStatus, adminId);
        statusUpdated.push(id);
      }

      eligible.push({
        email: registration.attendee.email,
        name: registration.attendee.name,
        event: { title: registration.event.title, email_theme: registration.event.email_theme },
      });
    }

    if (eligible.length === 0) {
      return { sent: 0, statusUpdated: statusUpdated.length, failed };
    }

    const result = await this.emailService.sendRejectionBatch(eligible, customMessage);
    return { sent: result.sent, statusUpdated: statusUpdated.length, failed };
  }

  async bulkUpdateStatus(
    registrationIds: string[],
    newStatus: string,
    adminId?: string,
  ) {
    const succeeded: Registration[] = [];
    const failed: { id: string; error: string }[] = [];

    for (const id of registrationIds) {
      try {
        const reg = await this.updateRegistrationStatus(id, newStatus, adminId);
        succeeded.push(reg);
      } catch (err) {
        failed.push({ id, error: err.message });
      }
    }

    return { succeeded, failed };
  }

  async scanQrCode(qrData: string) {
    let parsed: { registrationId?: string };
    try {
      parsed = JSON.parse(qrData);
    } catch {
      throw new BadRequestException('Invalid QR code data');
    }

    if (!parsed.registrationId) throw new BadRequestException('Invalid QR code: missing registration ID');

    const registration = await this.registrationRepo.findOne({
      where: { id: parsed.registrationId },
      relations: ['attendee', 'event', 'event.event_type'],
    });

    if (!registration) throw new NotFoundException('Registration not found');

    return {
      registrationId: registration.id,
      name: registration.attendee.name,
      email: registration.attendee.email,
      phone: registration.attendee.phone,
      cnic: registration.attendee.cnic,
      event: registration.event.title,
      event_id: registration.event_id,
      event_type: registration.event.event_type?.name,
      event_type_slug: registration.event.event_type?.slug,
      // backwards-compat alias
      workshop: registration.event.title,
      status: registration.status,
      checkedIn: registration.checked_in,
      acknowledged: registration.acknowledged,
      // Lets the scanner show whether the credits email went out when someone
      // already checked in is scanned again. Never throws.
      credits: {
        status: await this.creditsService.currentStatus(registration.id),
      },
    };
  }

  /** For event-scope checks before a check-in write. */
  async eventIdOfRegistration(registrationId: string): Promise<string> {
    const reg = await this.registrationRepo.findOne({
      where: { id: registrationId },
      select: ['id', 'event_id'],
    });
    if (!reg) throw new NotFoundException('Registration not found');
    return reg.event_id;
  }

  async markAttendedFromScan(registrationId: string, adminId?: string) {
    const registration = await this.registrationRepo.findOne({
      where: { id: registrationId },
      relations: ['attendee', 'event'],
    });
    if (!registration) throw new NotFoundException('Registration not found');

    const previousStatus = registration.status;
    const wasCheckedIn = registration.checked_in;
    registration.status = 'attended';
    registration.checked_in = true;
    // Keep the first check-in time on a re-scan; it feeds the credits follow-up's
    // "minutes since check-in". Un-checking at the desk clears it, so a later
    // re-check-in gets a fresh time.
    registration.checked_in_at = registration.checked_in_at ?? new Date();
    const saved = await this.registrationRepo.save(registration);

    await this.recordStatusChange(
      saved,
      previousStatus,
      adminId,
      ACTIVITY_SOURCE.QR_SCAN,
    );
    await this.activity.record({
      attendeeId: saved.attendee_id,
      eventId: saved.event_id,
      registrationId: saved.id,
      kind: ACTIVITY_KIND.CHECKIN_CHECKED_IN,
      result: wasCheckedIn ? 'duplicate' : 'accepted',
      source: ACTIVITY_SOURCE.QR_SCAN,
      metadata: { status_before: previousStatus },
      ...this.adminActor(adminId),
    });

    // Queue the credits email after the check-in is saved. queueOnCheckin never
    // throws, but a failure here must not undo or fail the check-in either way.
    let credits: { status: string };
    try {
      credits = await this.creditsService.queueOnCheckin(
        saved.id,
        'qr_scan',
        adminId,
      );
    } catch {
      credits = { status: 'queue_error' };
    }
    return { ...saved, credits };
  }

  /**
   * Reverses a QR check-in after an organizer voided the scan: no longer
   * checked in, and "attended" goes back to the seat they held. Credits
   * already emailed are left alone.
   */
  async undoCheckinFromVoid(registrationId: string, adminId?: string) {
    const registration = await this.registrationRepo.findOne({
      where: { id: registrationId },
    });
    if (!registration) throw new NotFoundException('Registration not found');
    if (!registration.checked_in && registration.status !== 'attended')
      return registration;

    const previousStatus = registration.status;
    registration.checked_in = false;
    registration.checked_in_at = null;
    if (registration.status === 'attended') registration.status = 'confirmed';
    const saved = await this.registrationRepo.save(registration);

    await this.recordStatusChange(saved, previousStatus, adminId);
    await this.activity.record({
      attendeeId: saved.attendee_id,
      eventId: saved.event_id,
      registrationId: saved.id,
      kind: ACTIVITY_KIND.CHECKIN_UNDONE,
      source: ACTIVITY_SOURCE.ADMIN_PANEL,
      metadata: { via: 'scan_voided' },
      ...this.adminActor(adminId),
    });
    return saved;
  }

  async getCheckinStats(eventId: string) {
    const total = await this.registrationRepo.count({
      where: { event_id: eventId, checked_in: true, deleted_at: IsNull() },
    });
    const unacknowledged = await this.registrationRepo.count({
      where: { event_id: eventId, checked_in: true, acknowledged: false, deleted_at: IsNull() },
    });
    return { checkedIn: total, unacknowledgedCheckedIn: unacknowledged };
  }

  async searchCheckin(eventId: string, query: string) {
    const qb = this.registrationRepo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.attendee', 'a')
      .where('r.event_id = :eventId', { eventId })
      .andWhere('r.deleted_at IS NULL');

    if (query) {
      qb.andWhere('(LOWER(a.name) LIKE :q OR LOWER(a.email) LIKE :q)', { q: `%${query.toLowerCase()}%` });
    }

    return qb.orderBy('a.name', 'ASC').getMany();
  }

  async toggleCheckin(registrationId: string, adminId?: string) {
    const reg = await this.registrationRepo.findOne({ where: { id: registrationId } });
    if (!reg) throw new Error('Registration not found');
    reg.checked_in = !reg.checked_in;
    reg.checked_in_at = reg.checked_in ? new Date() : null;
    const saved = await this.registrationRepo.save(reg);
    await this.activity.record({
      attendeeId: saved.attendee_id,
      eventId: saved.event_id,
      registrationId: saved.id,
      kind: saved.checked_in
        ? ACTIVITY_KIND.CHECKIN_CHECKED_IN
        : ACTIVITY_KIND.CHECKIN_UNDONE,
      source: ACTIVITY_SOURCE.DESK,
      ...this.adminActor(adminId),
    });
    return saved;
  }

  async getEventsPaginated(page = 1, limit = 20) {
    const [events, total] = await this.eventRepo.findAndCount({
      relations: ['event_type'],
      order: { created_at: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const data: Array<any> = [];
    for (const e of events) {
      const registeredCount = await this.registrationRepo.count({
        where: { event_id: e.id, deleted_at: IsNull() },
      });
      data.push({ ...e, registered_count: registeredCount });
    }

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
}

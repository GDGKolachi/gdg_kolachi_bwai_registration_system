/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- raw SQL rows */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import {
  POOL_STATES,
  PoolState,
  deriveOutcome,
  summarize,
  todayInEventZone,
} from './profiles.util';

/** TypeORM's postgres `query()` returns [rows, count] for UPDATE ... RETURNING. */
function rowsOf(result: any): any[] {
  return Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
    ? result[0]
    : result;
}

/** Accepted QR action scans that no later entry voided. */
const LIVE_SCAN = `l.kind = 'qr_action.scan' AND l.result = 'accepted'
  AND NOT EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = l.id)`;

/** Same rules as deriveOutcome, for SQL aggregates. $1 is today (YYYY-MM-DD). */
const PAST = `(e.date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND e.date < $1)`;
const ATTENDED = `(r.checked_in OR r.status = 'attended')`;
const SEATED = `(${ATTENDED} OR (r.status IN ('shortlisted', 'confirmed') AND NOT r.acknowledgement_expired))`;

const SORTS: Record<string, string> = {
  name: 'a.name ASC',
  recent: 'last_active_at DESC NULLS LAST, a.name ASC',
  attended: 'events_attended DESC, a.name ASC',
  show_up: 'show_up_rate DESC NULLS LAST, events_attended DESC, a.name ASC',
  actions: 'actions_completed DESC, a.name ASC',
};

export interface DirectoryQuery {
  q?: string;
  poolId?: string;
  minAttended?: number;
  sort?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class ProfilesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private async q(sql: string, params: unknown[] = [], m?: EntityManager) {
    return rowsOf(await (m ?? this.db).query(sql, params));
  }

  // --------------------------------------------------------------- directory

  async directory(query: DirectoryQuery) {
    const limit = Math.min(Math.max(query.limit ?? 25, 1), 100);
    const page = Math.max(query.page ?? 1, 1);
    const params: unknown[] = [todayInEventZone()];
    const where: string[] = [];

    if (query.q?.trim()) {
      params.push(`%${query.q.trim().toLowerCase()}%`);
      const p = `$${params.length}`;
      where.push(
        `(lower(a.name) LIKE ${p} OR lower(a.email) LIKE ${p} OR lower(coalesce(a.university_org, '')) LIKE ${p})`,
      );
    }
    if (query.poolId) {
      params.push(query.poolId);
      where.push(
        `EXISTS (SELECT 1 FROM pool_memberships pm WHERE pm.attendee_id = a.id
                   AND pm.pool_id = $${params.length} AND pm.state <> 'left')`,
      );
    }
    if (query.minAttended) {
      params.push(query.minAttended);
      where.push(`coalesce(reg.events_attended, 0) >= $${params.length}`);
    }
    params.push(limit, (page - 1) * limit);
    const order = SORTS[query.sort ?? ''] ?? SORTS.recent;

    const rows = await this.q(
      `WITH reg AS (
         SELECT r.attendee_id,
                count(*)::int AS events_registered,
                count(*) FILTER (WHERE ${ATTENDED})::int AS events_attended,
                count(*) FILTER (WHERE ${PAST} AND ${SEATED})::int AS seated_past,
                count(*) FILTER (WHERE ${PAST} AND ${ATTENDED})::int AS attended_past
           FROM registrations r JOIN events e ON e.id = r.event_id
          WHERE r.deleted_at IS NULL
          GROUP BY r.attendee_id
       ),
       act AS (
         SELECT l.attendee_id,
                count(*) FILTER (WHERE ${LIVE_SCAN})::int AS actions_completed,
                coalesce(sum((l.metadata->>'points')::int) FILTER (WHERE ${LIVE_SCAN}), 0)::int AS points,
                max(l.occurred_at) AS last_active_at
           FROM activity_log l
          GROUP BY l.attendee_id
       )
       SELECT a.id, a.name, a.email, a.university_org, a.best_describes_you,
              a.password_hash IS NOT NULL AS has_password,
              coalesce(reg.events_registered, 0) AS events_registered,
              coalesce(reg.events_attended, 0) AS events_attended,
              coalesce(reg.seated_past, 0) AS seated_past,
              CASE WHEN coalesce(reg.seated_past, 0) = 0 THEN NULL
                   ELSE round(reg.attended_past::numeric / reg.seated_past, 2)::float END AS show_up_rate,
              coalesce(act.actions_completed, 0) AS actions_completed,
              coalesce(act.points, 0) AS points,
              act.last_active_at,
              coalesce((
                SELECT json_agg(json_build_object('id', tp.id, 'name', tp.name, 'state', pm.state) ORDER BY tp.name)
                  FROM pool_memberships pm JOIN talent_pools tp ON tp.id = pm.pool_id
                 WHERE pm.attendee_id = a.id AND pm.state <> 'left' AND tp.archived_at IS NULL
              ), '[]'::json) AS pools,
              count(*) OVER()::int AS total
         FROM attendees a
         LEFT JOIN reg ON reg.attendee_id = a.id
         LEFT JOIN act ON act.attendee_id = a.id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY ${order}
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    const total = rows[0]?.total ?? 0;
    return {
      data: rows.map((r) => {
        delete r.total;
        return r;
      }),
      total,
      page,
      limit,
    };
  }

  // ----------------------------------------------------------------- profile

  /**
   * Everything about one attendee, grouped by event. Recording the view is
   * part of reading it: super admins can see who opened which profile.
   */
  async profile(attendeeId: string, viewerId: string | null) {
    const [attendee] = await this.q(
      `SELECT id, name, email, phone, university_org, github, linkedin, gender,
              best_describes_you, created_at,
              password_hash IS NOT NULL AS has_password, password_set_at, onboarded_at
         FROM attendees WHERE id = $1`,
      [attendeeId],
    );
    if (!attendee) throw new NotFoundException('Attendee not found');
    await this.q(
      `INSERT INTO profile_views (admin_id, attendee_id) VALUES ($1, $2)`,
      [viewerId, attendeeId],
    );

    const today = todayInEventZone();

    const registrations = await this.q(
      `SELECT r.id, r.event_id, r.status, r.checked_in, r.checked_in_at, r.registered_at,
              r.acknowledged, r.acknowledgement_expired, r.deleted_at, r.registration_mode,
              r.is_captain, r.domain, r.track, r.slot, r.role_bucket, r.motivation,
              e.title AS event_title, e.date AS event_date, e.time AS event_time, e.venue AS event_venue,
              e.is_online AS event_is_online, et.name AS event_type, et.slug AS event_type_slug,
              t.team_number, t.name AS team_name,
              ar.score AS assessment_score, ar.max_score AS assessment_max,
              cr.redeemed_at AS credits_redeemed_at, cr.email_status AS credits_email_status
         FROM registrations r
         JOIN events e ON e.id = r.event_id
         LEFT JOIN event_types et ON et.id = e.event_type_id
         LEFT JOIN team_members tm ON tm.registration_id = r.id
         LEFT JOIN teams t ON t.id = tm.team_id
         LEFT JOIN assessment_responses ar ON ar.registration_id = r.id
         LEFT JOIN credit_redemptions cr ON cr.registration_id = r.id
        WHERE r.attendee_id = $1`,
      [attendeeId],
    );

    const activity = await this.q(
      `SELECT l.id, l.event_id, l.registration_id, l.kind, l.result, l.reason, l.source,
              l.actor_type, l.occurred_at, l.metadata, l.action_id, l.action_version, l.reverses_id,
              ad.name AS actor_name, qa.name AS action_name, qa.type AS action_type,
              EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = l.id) AS voided
         FROM activity_log l
         LEFT JOIN admins ad ON ad.id = l.actor_id
         LEFT JOIN qr_actions qa ON qa.id = l.action_id
        WHERE l.attendee_id = $1
        ORDER BY l.occurred_at, l.recorded_at`,
      [attendeeId],
    );

    // Form submissions (feedback, project submissions, ...) at every event.
    const responses = await this.q(
      `SELECT fr.id, fr.event_id, fr.action_id, fr.answers, fr.revision, fr.action_version,
              fr.submitted_at, fr.updated_at, qa.name AS form_name,
              EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = fr.activity_id) AS voided
         FROM form_responses fr JOIN qr_actions qa ON qa.id = fr.action_id
        WHERE fr.attendee_id = $1
        ORDER BY fr.submitted_at`,
      [attendeeId],
    );
    const formsOf = (eventId: string) =>
      responses.filter((f) => f.event_id === eventId);

    // Events with activity but no registration (e.g. a refused exception request).
    const regEventIds = new Set(registrations.map((r) => r.event_id));
    const extraEventIds = [
      ...new Set(
        activity
          .map((a) => a.event_id)
          .filter((id) => id && !regEventIds.has(id)),
      ),
    ];
    const extraEvents = extraEventIds.length
      ? await this.q(
          `SELECT e.id, e.title, e.date, e.time, e.venue, e.is_online, et.name AS type, et.slug AS type_slug
             FROM events e LEFT JOIN event_types et ON et.id = e.event_type_id
            WHERE e.id = ANY($1::uuid[])`,
          [extraEventIds],
        )
      : [];

    const byEvent = (eventId: string) =>
      activity.filter((a) => a.event_id === eventId);
    const actionsOf = (rows: any[]) => {
      const done = new Map<
        string,
        {
          action_id: string;
          name: string;
          type: string;
          count: number;
          points: number;
        }
      >();
      for (const a of rows) {
        if (a.kind !== 'qr_action.scan' || a.result !== 'accepted' || a.voided)
          continue;
        const key = a.action_id;
        const cur = done.get(key) ?? {
          action_id: key,
          name: a.action_name ?? a.metadata?.action_name ?? 'Action',
          type: a.action_type ?? a.metadata?.action_type ?? 'custom',
          count: 0,
          points: 0,
        };
        cur.count += 1;
        cur.points += Number(a.metadata?.points) || 0;
        done.set(key, cur);
      }
      return [...done.values()];
    };

    const events = [
      ...registrations.map((r) => {
        const timeline = byEvent(r.event_id);
        return {
          event: {
            id: r.event_id,
            title: r.event_title,
            date: r.event_date,
            time: r.event_time,
            venue: r.event_venue,
            is_online: r.event_is_online,
            type: r.event_type,
            type_slug: r.event_type_slug,
          },
          registration: {
            id: r.id,
            status: r.status,
            checked_in: r.checked_in,
            checked_in_at: r.checked_in_at,
            registered_at: r.registered_at,
            acknowledged: r.acknowledged,
            acknowledgement_expired: r.acknowledgement_expired,
            deleted_at: r.deleted_at,
            registration_mode: r.registration_mode,
            is_captain: r.is_captain,
            domain: r.domain,
            track: r.track,
            slot: r.slot,
            role_bucket: r.role_bucket,
            motivation: r.motivation,
          },
          outcome: deriveOutcome(r, r.event_date, today),
          team:
            r.team_number != null
              ? { number: r.team_number, name: r.team_name }
              : null,
          assessment:
            r.assessment_score != null
              ? { score: r.assessment_score, max_score: r.assessment_max }
              : null,
          credits: r.credits_email_status
            ? {
                email_status: r.credits_email_status,
                redeemed_at: r.credits_redeemed_at,
              }
            : null,
          actions: actionsOf(timeline),
          forms: formsOf(r.event_id),
          timeline,
        };
      }),
      ...extraEvents.map((e) => ({
        event: {
          id: e.id,
          title: e.title,
          date: e.date,
          time: e.time,
          venue: e.venue,
          is_online: e.is_online,
          type: e.type,
          type_slug: e.type_slug,
        },
        registration: null,
        outcome: { key: 'no_registration', label: 'No registration' },
        team: null,
        assessment: null,
        credits: null,
        actions: [],
        forms: formsOf(e.id),
        timeline: byEvent(e.id),
      })),
    ].sort((x, y) =>
      String(y.event.date ?? '').localeCompare(String(x.event.date ?? '')),
    );

    const summary = summarize(
      registrations.map((r) => ({ ...r, event_date: r.event_date })),
      today,
    );
    const allActions = actionsOf(activity);

    const [notes, pools, poolHistory] = await Promise.all([
      this.notes(attendeeId),
      this.q(
        `SELECT tp.id, tp.name, tp.description, pm.state, pm.reason, pm.decided_at, ad.name AS decided_by_name
           FROM talent_pools tp
           LEFT JOIN pool_memberships pm ON pm.pool_id = tp.id AND pm.attendee_id = $1
           LEFT JOIN admins ad ON ad.id = pm.decided_by
          WHERE tp.archived_at IS NULL OR pm.id IS NOT NULL
          ORDER BY tp.name`,
        [attendeeId],
      ),
      this.q(
        `SELECT h.pool_id, tp.name AS pool_name, h.from_state, h.to_state, h.reason, h.decided_at,
                ad.name AS decided_by_name
           FROM pool_membership_history h
           JOIN talent_pools tp ON tp.id = h.pool_id
           LEFT JOIN admins ad ON ad.id = h.decided_by
          WHERE h.attendee_id = $1
          ORDER BY h.decided_at DESC`,
        [attendeeId],
      ),
    ]);

    const assessments = events
      .map((e) => e.assessment)
      .filter(
        (a): a is { score: number; max_score: number } =>
          !!a && a.max_score > 0,
      );

    return {
      attendee,
      summary: {
        ...summary,
        actions_completed: allActions.reduce((n, a) => n + a.count, 0),
        points: allActions.reduce((n, a) => n + a.points, 0),
        best_assessment: assessments.length
          ? assessments.reduce((best, a) =>
              a.score / a.max_score > best.score / best.max_score ? a : best,
            )
          : null,
        teams: events.filter((e) => e.team).length,
        first_seen_at: attendee.created_at,
        last_active_at: activity.length
          ? activity[activity.length - 1].occurred_at
          : null,
      },
      pools,
      pool_history: poolHistory,
      notes,
      events,
    };
  }

  // ------------------------------------------------------------------- notes

  async notes(attendeeId: string) {
    return this.q(
      `SELECT n.id, n.body, n.created_at, n.event_id, e.title AS event_title, ad.name AS author_name
         FROM attendee_notes n
         LEFT JOIN events e ON e.id = n.event_id
         LEFT JOIN admins ad ON ad.id = n.author_id
        WHERE n.attendee_id = $1
        ORDER BY n.created_at DESC`,
      [attendeeId],
    );
  }

  async addNote(
    attendeeId: string,
    body: string,
    eventId: string | null,
    authorId: string,
  ) {
    const text = (body ?? '').trim();
    if (!text) throw new BadRequestException('Write something first');
    await this.assertAttendee(attendeeId);
    if (eventId) {
      const [reg] = await this.q(`SELECT 1 FROM events WHERE id = $1`, [
        eventId,
      ]);
      if (!reg) throw new BadRequestException('Unknown event');
    }
    const [note] = await this.q(
      `INSERT INTO attendee_notes (attendee_id, event_id, author_id, body)
       VALUES ($1, $2, $3, $4) RETURNING id, created_at`,
      [attendeeId, eventId, authorId, text],
    );
    return note;
  }

  private async assertAttendee(attendeeId: string) {
    const [row] = await this.q(`SELECT id FROM attendees WHERE id = $1`, [
      attendeeId,
    ]);
    if (!row) throw new NotFoundException('Attendee not found');
  }

  async views(attendeeId: string) {
    await this.assertAttendee(attendeeId);
    return this.q(
      `SELECT pv.viewed_at, ad.name AS admin_name, ad.email AS admin_email
         FROM profile_views pv LEFT JOIN admins ad ON ad.id = pv.admin_id
        WHERE pv.attendee_id = $1
        ORDER BY pv.viewed_at DESC LIMIT 200`,
      [attendeeId],
    );
  }

  // ------------------------------------------------------------- talent pools

  async listPools(includeArchived: boolean) {
    return this.q(
      `SELECT tp.id, tp.name, tp.description, tp.created_at, tp.archived_at,
              count(pm.id) FILTER (WHERE pm.state = 'candidate')::int AS candidates,
              count(pm.id) FILTER (WHERE pm.state = 'active')::int AS active,
              count(pm.id) FILTER (WHERE pm.state = 'left')::int AS left_count
         FROM talent_pools tp LEFT JOIN pool_memberships pm ON pm.pool_id = tp.id
        ${includeArchived ? '' : 'WHERE tp.archived_at IS NULL'}
        GROUP BY tp.id
        ORDER BY tp.archived_at NULLS FIRST, tp.name`,
    );
  }

  async createPool(
    name: string,
    description: string | undefined,
    adminId: string,
  ) {
    try {
      const [pool] = await this.q(
        `INSERT INTO talent_pools (name, description, created_by) VALUES ($1, $2, $3) RETURNING *`,
        [name.trim(), description?.trim() || null, adminId],
      );
      return pool;
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('A pool with that name already exists');
      }
      throw err;
    }
  }

  async updatePool(
    id: string,
    data: { name?: string; description?: string; archived?: boolean },
  ) {
    const [current] = await this.q(`SELECT * FROM talent_pools WHERE id = $1`, [
      id,
    ]);
    if (!current) throw new NotFoundException('Pool not found');
    try {
      const [pool] = await this.q(
        `UPDATE talent_pools SET name = $2, description = $3,
                archived_at = CASE WHEN $4 THEN coalesce(archived_at, now()) ELSE NULL END
          WHERE id = $1 RETURNING *`,
        [
          id,
          data.name?.trim() || current.name,
          data.description !== undefined
            ? data.description.trim() || null
            : current.description,
          data.archived ?? current.archived_at !== null,
        ],
      );
      return pool;
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('A pool with that name already exists');
      }
      throw err;
    }
  }

  async poolMembers(poolId: string) {
    const [pool] = await this.q(`SELECT id FROM talent_pools WHERE id = $1`, [
      poolId,
    ]);
    if (!pool) throw new NotFoundException('Pool not found');
    return this.q(
      `SELECT pm.attendee_id, a.name, a.email, a.university_org, pm.state, pm.reason, pm.decided_at,
              ad.name AS decided_by_name,
              (SELECT count(*)::int FROM registrations r
                WHERE r.attendee_id = a.id AND r.deleted_at IS NULL
                  AND (r.checked_in OR r.status = 'attended')) AS events_attended
         FROM pool_memberships pm
         JOIN attendees a ON a.id = pm.attendee_id
         LEFT JOIN admins ad ON ad.id = pm.decided_by
        WHERE pm.pool_id = $1
        ORDER BY CASE pm.state WHEN 'active' THEN 0 WHEN 'candidate' THEN 1 ELSE 2 END, a.name`,
      [poolId],
    );
  }

  /**
   * Moves an attendee into a pool state. Every change needs a reason and is
   * kept in the history, so the next organizer can see why someone was
   * picked or dropped.
   */
  async setMembership(
    poolId: string,
    attendeeId: string,
    state: string,
    reason: string,
    adminId: string,
  ) {
    if (!POOL_STATES.includes(state as PoolState)) {
      throw new BadRequestException(
        `State must be one of: ${POOL_STATES.join(', ')}`,
      );
    }
    const text = (reason ?? '').trim();
    if (text.length < 3)
      throw new BadRequestException('Give a reason for this decision');
    await this.assertAttendee(attendeeId);

    return this.db.transaction(async (m) => {
      const [pool] = await this.q(
        `SELECT archived_at FROM talent_pools WHERE id = $1`,
        [poolId],
        m,
      );
      if (!pool) throw new NotFoundException('Pool not found');
      if (pool.archived_at)
        throw new BadRequestException('This pool is archived');

      const [current] = await this.q(
        `SELECT state FROM pool_memberships WHERE pool_id = $1 AND attendee_id = $2 FOR UPDATE`,
        [poolId, attendeeId],
        m,
      );
      if (current?.state === state) {
        throw new BadRequestException(`Already ${state} in this pool`);
      }
      if (!current && state === 'left') {
        throw new BadRequestException('They are not in this pool');
      }

      await this.q(
        `INSERT INTO pool_memberships (pool_id, attendee_id, state, reason, decided_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (pool_id, attendee_id) DO UPDATE
           SET state = EXCLUDED.state, reason = EXCLUDED.reason,
               decided_by = EXCLUDED.decided_by, decided_at = now()`,
        [poolId, attendeeId, state, text, adminId],
        m,
      );
      await this.q(
        `INSERT INTO pool_membership_history (pool_id, attendee_id, from_state, to_state, reason, decided_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [poolId, attendeeId, current?.state ?? null, state, text, adminId],
        m,
      );
      return {
        pool_id: poolId,
        attendee_id: attendeeId,
        from: current?.state ?? null,
        state,
      };
    });
  }
}

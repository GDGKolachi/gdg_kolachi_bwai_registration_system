/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- raw SQL rows */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AdminService } from '../admin/admin.service';
import {
  ACTIVITY_KIND,
  ACTIVITY_SOURCE,
  ActivitySource,
} from '../activity/activity.constants';
import { insertForAttendee } from '../activity/activity.util';
import {
  QR_ACTION_STATES,
  QR_ACTION_TRANSITIONS,
  QrActionRules,
  QrActionState,
  QrActionType,
} from './qr-actions.constants';
import {
  ATTENDEE_SCANNER,
  evaluateScan,
  normalizeRules,
  parsePass,
} from './qr-actions.rules';
import { CreateQrActionDto, UpdateQrActionDto } from './dto';
import { FormDefinition, checkAnswers, normalizeForm } from './qr-forms';

export interface Scanner {
  id: string;
  role: string;
}

/** TypeORM's postgres `query()` returns [rows, count] for UPDATE ... RETURNING. */
function rowsOf(result: any): any[] {
  return Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
    ? result[0]
    : result;
}

const REG_SELECT = `SELECT r.id, r.attendee_id, r.event_id, r.status, r.checked_in, r.deleted_at,
         r.acknowledged, a.name AS attendee_name
    FROM registrations r JOIN attendees a ON a.id = r.attendee_id`;

/** Accepted scans of an action that no later entry voided. */
const LIVE_SCANS = `
  l.kind = 'qr_action.scan' AND l.result = 'accepted'
  AND NOT EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = l.id)`;

/**
 * The form a `form` action carries: validated from the request, or the
 * current one when the request leaves it out. Other types carry none.
 */
function formFor(
  type: QrActionType,
  input: unknown,
  current: FormDefinition | null,
): FormDefinition | null {
  if (type !== 'form') return null;
  if (input === undefined && current) return current;
  return normalizeForm(input);
}

/** A response's own accepted scan, unless an organizer voided it. */
const RESPONSE_VOIDED = `EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = fr.activity_id)`;

@Injectable()
export class QrActionsService {
  private readonly logger = new Logger(QrActionsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly admin: AdminService,
  ) {}

  private async q(sql: string, params: unknown[] = [], m?: EntityManager) {
    return rowsOf(await (m ?? this.db).query(sql, params));
  }

  // ------------------------------------------------------------------ reads

  async listForEvent(eventId: string, onlyActive: boolean) {
    return this.q(
      `SELECT qa.*,
              (SELECT count(*)::int FROM activity_log l WHERE l.action_id = qa.id AND ${LIVE_SCANS}) AS accepted_count,
              (SELECT count(*)::int FROM activity_log l WHERE l.action_id = qa.id) AS attempt_count
         FROM qr_actions qa
        WHERE qa.event_id = $1 ${onlyActive ? `AND qa.state = 'active'` : ''}
        ORDER BY CASE qa.state WHEN 'active' THEN 0 WHEN 'paused' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END,
                 qa.created_at`,
      [eventId],
    );
  }

  /** Active actions across events, for the scanner's picker. */
  async listActive() {
    return this.q(
      `SELECT qa.id, qa.name, qa.type, qa.event_id, qa.rules, e.title AS event_title, e.date AS event_date
         FROM qr_actions qa JOIN events e ON e.id = qa.event_id
        WHERE qa.state = 'active' AND qa.type <> 'form'
        ORDER BY e.date DESC, e.title, qa.name`,
    );
  }

  private async load(id: string, m?: EntityManager) {
    const [row] = await this.q(
      `SELECT * FROM qr_actions WHERE id = $1`,
      [id],
      m,
    );
    if (!row) throw new NotFoundException('QR action not found');
    return row;
  }

  private async attemptCount(id: string, m?: EntityManager): Promise<number> {
    const [row] = await this.q(
      `SELECT count(*)::int AS n FROM activity_log WHERE action_id = $1`,
      [id],
      m,
    );
    return row.n;
  }

  async get(id: string) {
    const action = await this.load(id);
    const history = await this.q(
      `SELECT version, change, snapshot, changed_by, changed_at
         FROM qr_action_history WHERE action_id = $1 ORDER BY changed_at, version`,
      [id],
    );
    const [counts] = await this.q(
      `SELECT count(*) FILTER (WHERE ${LIVE_SCANS})::int AS accepted,
              count(*) FILTER (WHERE l.kind = 'qr_action.scan')::int AS attempts,
              count(DISTINCT l.registration_id) FILTER (WHERE ${LIVE_SCANS})::int AS people
         FROM activity_log l WHERE l.action_id = $1`,
      [id],
    );
    return { ...action, history, counts };
  }

  async scans(id: string, limit = 50) {
    await this.load(id);
    return this.q(
      `SELECT l.id, l.occurred_at, l.result, l.reason, l.action_version, l.actor_id,
              l.actor_type, l.registration_id, a.name AS attendee_name,
              ad.name AS scanned_by_name,
              EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = l.id) AS voided
         FROM activity_log l JOIN attendees a ON a.id = l.attendee_id
         LEFT JOIN admins ad ON ad.id = l.actor_id
        WHERE l.action_id = $1 AND l.kind = 'qr_action.scan'
        ORDER BY l.occurred_at DESC LIMIT $2`,
      [id, Math.min(Math.max(limit, 1), 200)],
    );
  }

  // ------------------------------------------------------------ add / modify

  private async assertPrerequisites(
    eventId: string,
    rules: QrActionRules,
    m?: EntityManager,
  ) {
    const ids = rules.prerequisites.map((p) => p.action_id);
    if (ids.length === 0) return;
    const rows = await this.q(
      `SELECT id FROM qr_actions WHERE id = ANY($1::uuid[]) AND event_id = $2`,
      [ids, eventId],
      m,
    );
    if (rows.length !== ids.length) {
      throw new BadRequestException(
        'Prerequisites must be actions of the same event',
      );
    }
  }

  private async writeHistory(
    m: EntityManager,
    action: any,
    change: 'created' | 'edited' | 'state',
    adminId: string | null,
  ) {
    const snapshot = {
      name: action.name,
      description: action.description,
      type: action.type,
      state: action.state,
      rules: action.rules,
      points: action.points,
      form: action.form ?? null,
    };
    await this.q(
      `INSERT INTO qr_action_history (action_id, version, change, snapshot, changed_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [action.id, action.version, change, JSON.stringify(snapshot), adminId],
      m,
    );
  }

  async create(
    eventId: string,
    dto: CreateQrActionDto,
    adminId: string | null,
  ) {
    const [event] = await this.q(`SELECT id FROM events WHERE id = $1`, [
      eventId,
    ]);
    if (!event) throw new NotFoundException('Event not found');
    const type = dto.type as QrActionType;
    const rules = normalizeRules(type, dto.rules);
    const form = formFor(type, dto.form, null);
    await this.assertPrerequisites(eventId, rules);

    return this.db.transaction(async (m) => {
      const [action] = await this.q(
        `INSERT INTO qr_actions (event_id, name, description, type, rules, points, created_by, form)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb) RETURNING *`,
        [
          eventId,
          dto.name.trim(),
          dto.description?.trim() || null,
          type,
          JSON.stringify(rules),
          dto.points ?? 0,
          adminId,
          form ? JSON.stringify(form) : null,
        ],
        m,
      );
      await this.writeHistory(m, action, 'created', adminId);
      return action;
    });
  }

  /**
   * Every edit raises the version; scans record the version they were judged
   * under, so history stays readable after rules change. Type is fixed once
   * the action has any activity; the event is never editable.
   */
  async update(id: string, dto: UpdateQrActionDto, adminId: string | null) {
    return this.db.transaction(async (m) => {
      const current = await this.load(id, m);
      if (current.state === 'archived') {
        throw new BadRequestException(
          'Archived actions are read-only. Restore it first.',
        );
      }
      const type = (dto.type ?? current.type) as QrActionType;
      if (type !== current.type && (await this.attemptCount(id, m)) > 0) {
        throw new ConflictException(
          'This action has scans, so its type is fixed. Archive it and create a new one.',
        );
      }
      const rules =
        dto.rules !== undefined || type !== current.type
          ? normalizeRules(type, { ...current.rules, ...(dto.rules ?? {}) }, id)
          : current.rules;
      await this.assertPrerequisites(current.event_id, rules, m);
      const form = formFor(type, dto.form, current.form);

      const [action] = await this.q(
        `UPDATE qr_actions SET name = $2, description = $3, type = $4, rules = $5::jsonb,
                points = $6, form = $7::jsonb, version = version + 1, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [
          id,
          dto.name?.trim() || current.name,
          dto.description !== undefined
            ? dto.description?.trim() || null
            : current.description,
          type,
          JSON.stringify(rules),
          dto.points ?? current.points,
          form ? JSON.stringify(form) : null,
        ],
        m,
      );
      await this.writeHistory(m, action, 'edited', adminId);
      return action;
    });
  }

  async setState(id: string, state: string, adminId: string | null) {
    if (!QR_ACTION_STATES.includes(state as QrActionState)) {
      throw new BadRequestException(`Unknown state "${state}"`);
    }
    return this.db.transaction(async (m) => {
      const current = await this.load(id, m);
      const allowed =
        QR_ACTION_TRANSITIONS[current.state as QrActionState] ?? [];
      if (!allowed.includes(state as QrActionState)) {
        throw new BadRequestException(
          `Cannot go from ${current.state} to ${state}. Allowed: ${allowed.join(', ') || 'none'}`,
        );
      }
      const [action] = await this.q(
        `UPDATE qr_actions SET state = $2, updated_at = now(),
                archived_at = CASE WHEN $3 THEN now() ELSE NULL END
          WHERE id = $1 RETURNING *`,
        [id, state, state === 'archived'],
        m,
      );
      await this.writeHistory(m, action, 'state', adminId);
      return action;
    });
  }

  /** Destroy: only while nothing references the action; afterwards archive. */
  async remove(id: string) {
    return this.db.transaction(async (m) => {
      await this.load(id, m);
      const attempts = await this.attemptCount(id, m);
      if (attempts > 0) {
        throw new ConflictException(
          `This action has ${attempts} recorded scan${attempts === 1 ? '' : 's'}. Archive it instead, so the history stays.`,
        );
      }
      const [dependent] = await this.q(
        `SELECT name FROM qr_actions
          WHERE id <> $1 AND rules->'prerequisites' @> jsonb_build_array(jsonb_build_object('action_id', $1::text))`,
        [id],
        m,
      );
      if (dependent) {
        throw new ConflictException(
          `"${dependent.name}" requires this action. Remove that prerequisite first.`,
        );
      }
      await this.q(`DELETE FROM qr_actions WHERE id = $1`, [id], m);
      return { deleted: true };
    });
  }

  // ---------------------------------------------------------------- scanning

  /**
   * Scanner step one: who is this pass, and what can be marked for them now?
   * Read-only; nothing is recorded until the volunteer confirms an action
   * (POST /qr-actions/:id/scan, which judges again under the lock).
   *
   * Check-in comes first: until the registration is checked in, only
   * check-in is offered. When the event has no active check-in action, the
   * plain check-in (markAttendedFromScan) is offered instead.
   */
  async lookup(eventId: string, qrData: string, scanner: Scanner) {
    const registrationId = parsePass(qrData);
    if (!registrationId) throw new BadRequestException('Not an attendee pass');
    const [reg] = await this.q(`${REG_SELECT} WHERE r.id = $1`, [
      registrationId,
    ]);
    if (!reg) throw new NotFoundException('Registration not found');
    if (reg.event_id !== eventId) {
      const [other] = await this.q(`SELECT title FROM events WHERE id = $1`, [
        reg.event_id,
      ]);
      throw new BadRequestException(
        `This pass is for ${other?.title ? `"${other.title}"` : 'a different event'}, not this one`,
      );
    }

    const actions = await this.q(
      `SELECT qa.id, qa.name, qa.description, qa.type, qa.state, qa.rules, qa.points, qa.event_id,
              count(l.id) FILTER (WHERE l.registration_id = $2)::int AS mine,
              count(l.id)::int AS total
         FROM qr_actions qa
         LEFT JOIN activity_log l ON l.action_id = qa.id AND ${LIVE_SCANS}
        WHERE qa.event_id = $1 AND qa.state = 'active' AND qa.type <> 'form'
        GROUP BY qa.id
        ORDER BY qa.created_at`,
      [eventId, reg.id],
    );
    // Prerequisites are actions of the same event, active or not.
    const mineByAction = Object.fromEntries(
      (
        await this.q(
          `SELECT l.action_id, qa.name, count(*)::int AS n
             FROM activity_log l JOIN qr_actions qa ON qa.id = l.action_id
            WHERE qa.event_id = $1 AND l.registration_id = $2 AND ${LIVE_SCANS}
            GROUP BY l.action_id, qa.name`,
          [eventId, reg.id],
        )
      ).map((r) => [r.action_id, r.n]),
    );
    const names = Object.fromEntries(
      (
        await this.q(`SELECT id, name FROM qr_actions WHERE event_id = $1`, [
          eventId,
        ])
      ).map((r) => [r.id, r.name]),
    );

    const now = new Date();
    const needsCheckin = !reg.checked_in;
    const judged = actions
      .filter((a) =>
        needsCheckin ? a.type === 'check_in' : a.type !== 'check_in',
      )
      .map((a) => {
        const decision = evaluateScan({
          action: {
            event_id: a.event_id,
            type: a.type,
            state: a.state,
            rules: a.rules,
          },
          registration: {
            event_id: reg.event_id,
            status: reg.status,
            checked_in: reg.checked_in,
            deleted: !!reg.deleted_at,
          },
          scannerRole: scanner.role,
          now,
          acceptedForRegistration: a.mine,
          acceptedTotal: a.total,
          prerequisiteCounts: mineByAction,
          prerequisiteNames: names,
        });
        const rules = a.rules as QrActionRules;
        return {
          id: a.id,
          name: a.name,
          description: a.description,
          type: a.type,
          points: a.points,
          eligible: decision.result === 'accepted',
          result: decision.result,
          reason: decision.reason,
          counts: {
            for_attendee: a.mine,
            limit_per_attendee: rules.max_per_attendee || null,
            total: a.total,
            capacity: rules.capacity,
          },
        };
      })
      .sort((x, y) => Number(y.eligible) - Number(x.eligible));

    return {
      attendee: {
        registration_id: reg.id,
        name: reg.attendee_name,
        status: reg.status,
        checked_in: reg.checked_in,
        acknowledged: reg.acknowledged,
        deleted: !!reg.deleted_at,
      },
      needs_checkin: needsCheckin,
      // No check-in action is live for this event: offer the plain check-in.
      builtin_checkin:
        needsCheckin &&
        !reg.deleted_at &&
        !actions.some((a) => a.type === 'check_in'),
      actions: judged,
    };
  }

  /**
   * Judges and records one scan. Runs under a per-action advisory lock so two
   * scanners cannot both slip under a limit or capacity. `clientScanId` makes
   * a retried request (double tap, flaky network) return the first answer.
   */
  async scan(
    id: string,
    qrData: string,
    scanner: Scanner,
    clientScanId?: string,
  ) {
    const registrationId = parsePass(qrData);
    if (!registrationId) throw new BadRequestException('Not an attendee pass');

    const [reg] = await this.q(`${REG_SELECT} WHERE r.id = $1`, [
      registrationId,
    ]);
    if (!reg) throw new NotFoundException('Registration not found');

    return this.judgeAndRecord(id, reg, {
      actorType: 'admin',
      actorId: scanner.id,
      role: scanner.role,
      source: ACTIVITY_SOURCE.QR_SCAN,
      dedupeKey: clientScanId ? `scan:${id}:${clientScanId}` : null,
    });
  }

  /**
   * An attendee recording an activity themselves by scanning its station QR
   * (My Event page). Uses their registration for the action's event; the
   * engine refuses unless the action allows self-scan.
   */
  /** The attendee's registration for the event of a station's action. */
  private async stationRegistration(actionId: string, attendeeId: string) {
    const [action] = await this.q(`SELECT * FROM qr_actions WHERE id = $1`, [
      actionId,
    ]);
    if (!action) throw new NotFoundException('This station is not available');
    const [reg] = await this.q(
      `${REG_SELECT}
        WHERE r.attendee_id = $1 AND r.event_id = $2
        ORDER BY r.deleted_at NULLS FIRST, r.registered_at DESC LIMIT 1`,
      [attendeeId, action.event_id],
    );
    if (!reg)
      throw new BadRequestException('You are not registered for this event');
    return { action, reg };
  }

  async selfScan(
    actionId: string,
    attendeeId: string,
    clientScanId?: string,
    answers?: unknown,
  ) {
    const { reg } = await this.stationRegistration(actionId, attendeeId);
    return this.judgeAndRecord(actionId, reg, {
      actorType: 'attendee',
      actorId: null,
      role: ATTENDEE_SCANNER,
      source: ACTIVITY_SOURCE.STATION_SELF_SCAN,
      dedupeKey: clientScanId ? `self:${actionId}:${clientScanId}` : null,
      answers,
    });
  }

  private async judgeAndRecord(
    id: string,
    reg: any,
    by: {
      actorType: 'admin' | 'attendee';
      actorId: string | null;
      role: string;
      source: ActivitySource;
      dedupeKey: string | null;
      /** Form actions only: the attendee's answers, by question id. */
      answers?: unknown;
    },
  ) {
    const registrationId = reg.id as string;
    const dedupeKey = by.dedupeKey;
    const outcome = await this.db.transaction(async (m) => {
      await this.q(`SELECT pg_advisory_xact_lock(hashtext($1))`, [id], m);
      const action = await this.load(id, m);

      if (dedupeKey) {
        const [prior] = await this.q(
          `SELECT l.id, l.result, l.reason, fr.id AS response_id
             FROM activity_log l LEFT JOIN form_responses fr ON fr.activity_id = l.id
            WHERE l.dedupe_key = $1`,
          [dedupeKey],
          m,
        );
        if (prior)
          return {
            action,
            entryId: prior.id,
            decision: prior,
            replay: true,
            responseId: (prior.response_id as string | null) ?? null,
          };
      }

      // A form is filled in by the attendee: volunteers cannot scan it, and
      // answers are checked before anything is recorded.
      let stored: ReturnType<typeof checkAnswers> | null = null;
      if (action.type === 'form') {
        if (by.actorType !== 'attendee') {
          throw new BadRequestException(
            'Forms are filled in by attendees on their phones, from the station QR',
          );
        }
        if (by.answers === undefined) {
          throw new BadRequestException('Fill in the form to take part');
        }
        stored = checkAnswers(action.form as FormDefinition, by.answers);
      }

      const [counts] = await this.q(
        `SELECT count(*) FILTER (WHERE l.registration_id = $2)::int AS mine,
                count(*)::int AS total
           FROM activity_log l WHERE l.action_id = $1 AND ${LIVE_SCANS}`,
        [id, registrationId],
        m,
      );
      const prereqIds = (action.rules as QrActionRules).prerequisites.map(
        (p) => p.action_id,
      );
      const prereqRows = prereqIds.length
        ? await this.q(
            `SELECT qa.id, qa.name,
                    (SELECT count(*)::int FROM activity_log l
                      WHERE l.action_id = qa.id AND l.registration_id = $2 AND ${LIVE_SCANS}) AS n
               FROM qr_actions qa WHERE qa.id = ANY($1::uuid[])`,
            [prereqIds, registrationId],
            m,
          )
        : [];

      const decision = evaluateScan({
        action: {
          event_id: action.event_id,
          type: action.type,
          state: action.state,
          rules: action.rules,
        },
        registration: {
          event_id: reg.event_id,
          status: reg.status,
          checked_in: reg.checked_in,
          deleted: !!reg.deleted_at,
        },
        scannerRole: by.role,
        now: new Date(),
        acceptedForRegistration: counts.mine,
        acceptedTotal: counts.total,
        prerequisiteCounts: Object.fromEntries(
          prereqRows.map((r) => [r.id, r.n]),
        ),
        prerequisiteNames: Object.fromEntries(
          prereqRows.map((r) => [r.id, r.name]),
        ),
      });

      const stmt = insertForAttendee({
        attendeeId: reg.attendee_id,
        // A pass from another event is logged against the pass's own event.
        eventId: reg.event_id,
        registrationId: reg.id,
        kind: ACTIVITY_KIND.QR_ACTION_SCAN,
        result: decision.result,
        reason: decision.reason,
        actorType: by.actorType,
        actorId: by.actorId,
        source: by.source,
        metadata: {
          action_name: action.name,
          action_type: action.type,
          action_event_id: action.event_id,
          points: decision.result === 'accepted' ? action.points : 0,
        },
        actionId: action.id,
        actionVersion: action.version,
        dedupeKey,
      });
      const [entry] = await this.q(stmt.sql, stmt.params, m);
      let responseId: string | null = null;
      if (stored && entry && decision.result === 'accepted') {
        const [row] = await this.q(
          `INSERT INTO form_responses
             (action_id, activity_id, event_id, attendee_id, registration_id, action_version, answers)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) RETURNING id`,
          [
            action.id,
            entry.id,
            action.event_id,
            reg.attendee_id,
            reg.id,
            action.version,
            JSON.stringify(stored),
          ],
          m,
        );
        responseId = row.id;
      }
      return {
        action,
        entryId: entry?.id ?? null,
        decision,
        replay: false,
        responseId,
        counts: {
          mine: counts.mine + (decision.result === 'accepted' ? 1 : 0),
          total: counts.total + (decision.result === 'accepted' ? 1 : 0),
        },
      };
    });

    // Side effects run after commit, like every other check-in path.
    let checkin: { status: string; credits: string | null } | null = null;
    if (
      !outcome.replay &&
      outcome.decision.result === 'accepted' &&
      outcome.action.type === 'check_in'
    ) {
      try {
        const attended = await this.admin.markAttendedFromScan(
          reg.id,
          by.actorId ?? undefined,
        );
        checkin = {
          status: attended.status,
          credits: attended.credits?.status ?? null,
        };
      } catch (err) {
        this.logger.error(
          `Check-in side effect failed for ${reg.id}: ${(err as Error).message}`,
        );
        checkin = { status: 'error', credits: null };
      }
    }

    const rules = outcome.action.rules as QrActionRules;
    return {
      entry_id: outcome.entryId,
      result: outcome.decision.result,
      reason: outcome.decision.reason,
      replay: outcome.replay,
      response_id: outcome.responseId ?? null,
      action: {
        id: outcome.action.id,
        name: outcome.action.name,
        type: outcome.action.type,
        version: outcome.action.version,
      },
      attendee: {
        registration_id: reg.id,
        name: reg.attendee_name,
        status: checkin?.status === 'attended' ? 'attended' : reg.status,
      },
      counts: outcome.counts
        ? {
            for_attendee: outcome.counts.mine,
            limit_per_attendee: rules.max_per_attendee || null,
            total: outcome.counts.total,
            capacity: rules.capacity,
          }
        : null,
      checkin,
    };
  }

  /**
   * Cancels an accepted scan with a reason. The original entry stays.
   * Voiding a check-in also voids that person's other accepted scans at the
   * event (check-in is what unlocked them) and undoes the check-in itself.
   */
  async voidScan(entryId: string, reason: string, adminId: string) {
    const text = (reason ?? '').trim();
    if (text.length < 3)
      throw new BadRequestException('Give a reason for voiding');
    const outcome = await this.db.transaction(async (m) => {
      const [entry] = await this.q(
        `SELECT l.*, qa.type AS action_type
           FROM activity_log l LEFT JOIN qr_actions qa ON qa.id = l.action_id
          WHERE l.id = $1 AND l.kind = 'qr_action.scan'`,
        [entryId],
        m,
      );
      if (!entry) throw new NotFoundException('Scan not found');
      if (entry.result !== 'accepted') {
        throw new BadRequestException('Only accepted scans can be voided');
      }
      const isCheckin = entry.action_type === 'check_in';
      // Everything else this person has at the event, when check-in goes.
      const followers = isCheckin
        ? await this.q(
            `SELECT l.id, l.action_id, l.action_version FROM activity_log l
              WHERE l.registration_id = $1 AND l.id <> $2 AND ${LIVE_SCANS}
              ORDER BY l.occurred_at`,
            [entry.registration_id, entry.id],
            m,
          )
        : [];
      // Lock every affected action in a fixed order, so concurrent voids and
      // scans cannot deadlock.
      const actionIds = [
        ...new Set([entry.action_id, ...followers.map((f) => f.action_id)]),
      ].sort();
      for (const id of actionIds) {
        await this.q(`SELECT pg_advisory_xact_lock(hashtext($1))`, [id], m);
      }

      const insertVoid = async (
        target: { id: string; action_id: string; action_version: number },
        why: string,
      ) => {
        const stmt = insertForAttendee({
          attendeeId: entry.attendee_id,
          eventId: entry.event_id,
          registrationId: entry.registration_id,
          kind: ACTIVITY_KIND.QR_ACTION_VOIDED,
          reason: why,
          actorType: 'admin',
          actorId: adminId,
          source: ACTIVITY_SOURCE.ADMIN_PANEL,
          actionId: target.action_id,
          actionVersion: target.action_version,
          reversesId: target.id,
          metadata: target.id === entry.id ? {} : { cascade_from: entry.id },
          // One void per scan.
          dedupeKey: `void:${target.id}`,
        });
        const [row] = await this.q(stmt.sql, stmt.params, m);
        return row;
      };

      const voided = await insertVoid(entry, text);
      if (!voided) throw new ConflictException('This scan is already voided');
      let cascaded = 0;
      for (const f of followers) {
        if (await insertVoid(f, `Check-in voided: ${text}`)) cascaded += 1;
      }

      // Another live check-in scan (a second gate, say) keeps them inside.
      let undoCheckin = false;
      if (isCheckin) {
        const [other] = await this.q(
          `SELECT 1 FROM activity_log l JOIN qr_actions qa ON qa.id = l.action_id
            WHERE l.registration_id = $1 AND qa.type = 'check_in' AND ${LIVE_SCANS}
            LIMIT 1`,
          [entry.registration_id],
          m,
        );
        undoCheckin = !other;
      }
      return {
        entryId: voided.id,
        registrationId: entry.registration_id as string,
        cascaded,
        undoCheckin,
      };
    });

    let checkinUndone = false;
    if (outcome.undoCheckin) {
      try {
        await this.admin.undoCheckinFromVoid(outcome.registrationId, adminId);
        checkinUndone = true;
      } catch (err) {
        this.logger.error(
          `Undoing check-in failed for ${outcome.registrationId}: ${(err as Error).message}`,
        );
      }
    }
    return {
      voided: true,
      entry_id: outcome.entryId,
      also_voided: outcome.cascaded,
      checkin_undone: checkinUndone,
    };
  }

  // ------------------------------------------------------------------ forms

  /**
   * An attendee changing their answers to a form that allows it, while the
   * action is open. The previous answers go to form_response_revisions and
   * the change is logged; the submission count does not change.
   */
  async updateFormResponse(
    responseId: string,
    attendeeId: string,
    answers: unknown,
  ) {
    return this.db.transaction(async (m) => {
      const [found] = await this.q(
        `SELECT fr.action_id FROM form_responses fr WHERE fr.id = $1 AND fr.attendee_id = $2`,
        [responseId, attendeeId],
        m,
      );
      if (!found) throw new NotFoundException('Response not found');
      await this.q(
        `SELECT pg_advisory_xact_lock(hashtext($1))`,
        [found.action_id],
        m,
      );
      const [res] = await this.q(
        `SELECT fr.*, ${RESPONSE_VOIDED} AS voided FROM form_responses fr WHERE fr.id = $1`,
        [responseId],
        m,
      );
      const action = await this.load(res.action_id, m);
      const form = action.form as FormDefinition;
      const rules = action.rules as QrActionRules;
      const now = new Date();
      if (res.voided) {
        throw new BadRequestException(
          'This response was cancelled by the organizers',
        );
      }
      if (!form?.allow_edit) {
        throw new BadRequestException('Answers to this form cannot be changed');
      }
      if (
        action.state !== 'active' ||
        (rules.window_end && now > new Date(rules.window_end))
      ) {
        throw new BadRequestException(
          'This form is closed, so answers cannot be changed',
        );
      }
      const stored = checkAnswers(form, answers);

      await this.q(
        `INSERT INTO form_response_revisions (response_id, revision, action_version, answers)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [res.id, res.revision, res.action_version, JSON.stringify(res.answers)],
        m,
      );
      const [updated] = await this.q(
        `UPDATE form_responses
            SET answers = $2::jsonb, revision = revision + 1, action_version = $3, updated_at = now()
          WHERE id = $1 RETURNING id, revision, submitted_at, updated_at, answers`,
        [res.id, JSON.stringify(stored), action.version],
        m,
      );
      const stmt = insertForAttendee({
        attendeeId: res.attendee_id,
        eventId: res.event_id,
        registrationId: res.registration_id,
        kind: ACTIVITY_KIND.QR_ACTION_FORM_UPDATED,
        result: 'info',
        actorType: 'attendee',
        actorId: null,
        source: ACTIVITY_SOURCE.STATION_SELF_SCAN,
        metadata: {
          action_name: action.name,
          action_type: action.type,
          response_id: res.id,
          revision: updated.revision,
        },
        actionId: action.id,
        actionVersion: action.version,
      });
      await this.q(stmt.sql, stmt.params, m);
      return updated;
    });
  }

  /**
   * The station page of a form: the attendee's live responses, newest first,
   * and whether they may send one now (judged like a submission, without
   * recording anything), so they are not refused after filling it in.
   */
  async myResponses(actionId: string, attendeeId: string) {
    const { action, reg } = await this.stationRegistration(
      actionId,
      attendeeId,
    );
    const responses = await this.q(
      `SELECT fr.id, fr.answers, fr.revision, fr.submitted_at, fr.updated_at
         FROM form_responses fr
        WHERE fr.action_id = $1 AND fr.attendee_id = $2 AND NOT ${RESPONSE_VOIDED}
        ORDER BY fr.submitted_at DESC`,
      [actionId, attendeeId],
    );
    const [counts] = await this.q(
      `SELECT count(*) FILTER (WHERE l.registration_id = $2)::int AS mine,
              count(*)::int AS total
         FROM activity_log l WHERE l.action_id = $1 AND ${LIVE_SCANS}`,
      [actionId, reg.id],
    );
    const rules = action.rules as QrActionRules;
    const prereqIds = rules.prerequisites.map((p) => p.action_id);
    const prereqRows = prereqIds.length
      ? await this.q(
          `SELECT qa.id, qa.name,
                  (SELECT count(*)::int FROM activity_log l
                    WHERE l.action_id = qa.id AND l.registration_id = $2 AND ${LIVE_SCANS}) AS n
             FROM qr_actions qa WHERE qa.id = ANY($1::uuid[])`,
          [prereqIds, reg.id],
        )
      : [];
    const decision = evaluateScan({
      action: {
        event_id: action.event_id,
        type: action.type,
        state: action.state,
        rules,
      },
      registration: {
        event_id: reg.event_id,
        status: reg.status,
        checked_in: reg.checked_in,
        deleted: !!reg.deleted_at,
      },
      scannerRole: ATTENDEE_SCANNER,
      now: new Date(),
      acceptedForRegistration: counts.mine,
      acceptedTotal: counts.total,
      prerequisiteCounts: Object.fromEntries(
        prereqRows.map((r) => [r.id, r.n]),
      ),
      prerequisiteNames: Object.fromEntries(
        prereqRows.map((r) => [r.id, r.name]),
      ),
    });
    return { responses, eligibility: decision };
  }

  /** Every response to one form, for organizers, with who sent it. */
  async responses(actionId: string) {
    const action = await this.load(actionId);
    if (action.type !== 'form') {
      throw new BadRequestException('This action is not a form');
    }
    const rows = await this.q(
      `SELECT fr.id, fr.attendee_id, fr.registration_id, fr.answers, fr.revision,
              fr.action_version, fr.submitted_at, fr.updated_at, fr.activity_id,
              a.name AS attendee_name, a.email AS attendee_email,
              r.status AS registration_status,
              t.team_number, t.name AS team_name,
              ${RESPONSE_VOIDED} AS voided
         FROM form_responses fr
         JOIN attendees a ON a.id = fr.attendee_id
         JOIN registrations r ON r.id = fr.registration_id
         LEFT JOIN team_members tm ON tm.registration_id = r.id
         LEFT JOIN teams t ON t.id = tm.team_id
        WHERE fr.action_id = $1
        ORDER BY fr.submitted_at DESC`,
      [actionId],
    );
    return {
      action: {
        id: action.id,
        name: action.name,
        description: action.description,
        state: action.state,
        version: action.version,
        event_id: action.event_id,
        form: action.form,
      },
      responses: rows,
    };
  }

  /** The forms of an event with how many people answered each. */
  async eventForms(eventId: string) {
    return this.q(
      `SELECT qa.id, qa.name, qa.description, qa.state, qa.version, qa.form,
              count(fr.id) FILTER (WHERE NOT ${RESPONSE_VOIDED})::int AS responses,
              count(DISTINCT fr.attendee_id) FILTER (WHERE NOT ${RESPONSE_VOIDED})::int AS people,
              max(fr.submitted_at) AS last_response_at
         FROM qr_actions qa
         LEFT JOIN form_responses fr ON fr.action_id = qa.id
        WHERE qa.event_id = $1 AND qa.type = 'form'
        GROUP BY qa.id
        ORDER BY qa.created_at`,
      [eventId],
    );
  }

  /** Who sees paused, draft and archived actions too: those who manage them. */
  static canManage(permissions: string[] | undefined) {
    return (permissions ?? []).includes('qr_actions.manage');
  }

  /** The event an action belongs to, for event-scope checks. */
  async eventIdOf(id: string): Promise<string> {
    const [row] = await this.q(
      `SELECT event_id FROM qr_actions WHERE id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('QR action not found');
    return row.event_id as string;
  }
}

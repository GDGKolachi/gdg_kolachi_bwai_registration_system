import { BadRequestException } from '@nestjs/common';
import { ADMIN_ROLES } from '../common/enums/admin-role.enum';
import {
  MAX_PER_ATTENDEE_LIMIT,
  MAX_PREREQUISITES,
  QrActionRules,
  QrActionState,
  QrActionType,
  REGISTRATION_STATUSES,
  defaultRules,
} from './qr-actions.constants';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bad(message: string): never {
  throw new BadRequestException(message);
}

function subsetOf(
  value: unknown,
  allowed: readonly string[],
  field: string,
): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    bad(`${field} must be a non-empty list`);
  }
  if (!value.every((v): v is string => typeof v === 'string')) {
    bad(`${field} must be a list of text`);
  }
  const out = [...new Set(value)];
  const unknown = out.filter((v) => !allowed.includes(v));
  if (unknown.length) bad(`${field} has unknown values: ${unknown.join(', ')}`);
  return out;
}

function isoOrNull(value: unknown, field: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') {
    bad(`${field} must be a date and time`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) bad(`${field} must be a date and time`);
  return d.toISOString();
}

function intIn(
  value: unknown,
  min: number,
  max: number,
  field: string,
): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    bad(`${field} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

/**
 * Validates rules from the admin form and fills defaults for anything left
 * out. `actionId` is the action being edited, so it cannot require itself.
 */
export function normalizeRules(
  type: QrActionType,
  input: Partial<Record<keyof QrActionRules, unknown>> | undefined,
  actionId?: string,
): QrActionRules {
  const d = defaultRules(type);
  const r = input ?? {};
  const rules: QrActionRules = {
    allowed_statuses:
      r.allowed_statuses === undefined
        ? d.allowed_statuses
        : subsetOf(
            r.allowed_statuses,
            REGISTRATION_STATUSES,
            'allowed_statuses',
          ),
    max_per_attendee:
      r.max_per_attendee === undefined
        ? d.max_per_attendee
        : intIn(
            r.max_per_attendee,
            0,
            MAX_PER_ATTENDEE_LIMIT,
            'max_per_attendee',
          ),
    capacity:
      r.capacity === undefined || r.capacity === null || r.capacity === ''
        ? null
        : intIn(r.capacity, 1, 1_000_000, 'capacity'),
    window_start: isoOrNull(r.window_start, 'window_start'),
    window_end: isoOrNull(r.window_end, 'window_end'),
    scanner_roles:
      r.scanner_roles === undefined
        ? d.scanner_roles
        : subsetOf(r.scanner_roles, ADMIN_ROLES, 'scanner_roles'),
    // Check-in unlocks everything else at the event, so this is fixed by
    // type; only a form may be opened before check-in, if organizers say so.
    require_checked_in:
      type === 'form' && r.require_checked_in !== undefined
        ? r.require_checked_in !== false
        : d.require_checked_in,
    prerequisites: [],
    self_scan:
      type === 'form'
        ? true
        : r.self_scan === undefined
          ? d.self_scan
          : r.self_scan === true,
  };

  if (
    rules.window_start &&
    rules.window_end &&
    rules.window_start >= rules.window_end
  ) {
    bad('window_end must be after window_start');
  }
  if (type === 'check_in' && rules.self_scan) {
    bad(
      'Check-in cannot be self-scanned: someone has to see the person at the door',
    );
  }

  const prereqs = r.prerequisites ?? [];
  if (!Array.isArray(prereqs)) bad('prerequisites must be a list');
  if (prereqs.length > MAX_PREREQUISITES) {
    bad(`At most ${MAX_PREREQUISITES} prerequisites`);
  }
  const seen = new Set<string>();
  for (const p of prereqs as Array<Record<string, unknown>>) {
    const id = typeof p?.action_id === 'string' ? p.action_id : '';
    if (!UUID_RE.test(id)) bad('Each prerequisite needs an action_id');
    if (id === actionId) bad('An action cannot require itself');
    if (seen.has(id)) bad('Each prerequisite action may appear once');
    seen.add(id);
    rules.prerequisites.push({
      action_id: id,
      min_count: intIn(
        p.min_count ?? 1,
        1,
        MAX_PER_ATTENDEE_LIMIT,
        'min_count',
      ),
    });
  }
  return rules;
}

/**
 * The registration id inside an attendee pass. Accepts today's ticket QR
 * (JSON with `registrationId`) and a bare id typed at the desk. This is the
 * one place to change when the signed pass replaces the JSON payload.
 */
export function parsePass(qrData: string): string | null {
  const raw = (qrData ?? '').trim();
  if (UUID_RE.test(raw)) return raw.toLowerCase();
  try {
    const parsed = JSON.parse(raw) as { registrationId?: unknown };
    const id =
      typeof parsed?.registrationId === 'string' ? parsed.registrationId : '';
    return UUID_RE.test(id) ? id.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Shown to volunteers and attendees alike, so plain words. */
const STATE_REASON: Record<Exclude<QrActionState, 'active'>, string> = {
  draft: 'This activity has not opened yet',
  paused: 'This activity is paused for now. Try again in a few minutes',
  archived: 'This activity has ended',
};

/** Scanner role used when attendees scan a station QR themselves. */
export const ATTENDEE_SCANNER = 'attendee';

export interface ScanContext {
  action: {
    event_id: string;
    type: QrActionType;
    state: QrActionState;
    rules: QrActionRules;
  };
  registration: {
    event_id: string;
    status: string;
    checked_in: boolean;
    deleted: boolean;
  };
  scannerRole: string;
  now: Date;
  /** Accepted, not voided scans of this action. */
  acceptedForRegistration: number;
  acceptedTotal: number;
  /** Accepted, not voided scans of each prerequisite action, by action id. */
  prerequisiteCounts: Record<string, number>;
  /** Names for prerequisite actions, for the reason text. */
  prerequisiteNames?: Record<string, string>;
}

export interface ScanDecision {
  result: 'accepted' | 'rejected' | 'duplicate';
  reason: string | null;
}

/**
 * Decides one scan. Pure: the service gathers the counts under a lock and
 * records whatever this returns. Checks run from "wrong person or place" to
 * "already done" to "full", so the reason shown is the most useful one.
 */
export function evaluateScan(ctx: ScanContext): ScanDecision {
  const { action, registration: reg, now } = ctx;
  const rules = action.rules;
  const reject = (reason: string): ScanDecision => ({
    result: 'rejected',
    reason,
  });

  if (reg.deleted) return reject('Registration was deleted');
  if (reg.event_id !== action.event_id) {
    return reject('Pass is for a different event');
  }
  if (action.state !== 'active') return reject(STATE_REASON[action.state]);
  if (rules.window_start && now < new Date(rules.window_start)) {
    return reject('Action has not opened yet');
  }
  if (rules.window_end && now > new Date(rules.window_end)) {
    return reject('Action has closed');
  }
  if (ctx.scannerRole === ATTENDEE_SCANNER) {
    if (rules.self_scan !== true)
      return reject('Self-scan is off for this activity');
  } else if (!rules.scanner_roles.includes(ctx.scannerRole)) {
    return reject('Your role cannot scan this action');
  }
  if (!rules.allowed_statuses.includes(reg.status)) {
    return reject(`Registration is ${reg.status}`);
  }
  // Check-in is the scan that unlocks every other action at the event;
  // a form may waive it.
  const needsCheckin =
    action.type === 'form'
      ? rules.require_checked_in !== false
      : action.type !== 'check_in';
  if (needsCheckin && !reg.checked_in) {
    return reject('Not checked in yet. Check in at the entrance first');
  }
  for (const p of rules.prerequisites) {
    const have = ctx.prerequisiteCounts[p.action_id] ?? 0;
    if (have < p.min_count) {
      const name = ctx.prerequisiteNames?.[p.action_id] ?? 'a required action';
      return reject(`Needs ${name} ${p.min_count}× first (has ${have})`);
    }
  }
  if (
    rules.max_per_attendee > 0 &&
    ctx.acceptedForRegistration >= rules.max_per_attendee
  ) {
    return {
      result: 'duplicate',
      reason:
        rules.max_per_attendee === 1
          ? 'Already done'
          : `Limit of ${rules.max_per_attendee} reached`,
    };
  }
  if (rules.capacity !== null && ctx.acceptedTotal >= rules.capacity) {
    return reject('Capacity reached');
  }
  return { result: 'accepted', reason: null };
}

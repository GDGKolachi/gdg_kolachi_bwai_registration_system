import { createHmac, timingSafeEqual } from 'crypto';
import { siteOrigin } from '../credits/credits.util';

/** How long a My Event link works. A new one can be requested by email at any time. */
export const MY_EVENT_LINK_DAYS = 120;

const DAY_MS = 86_400_000;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

function secret(): string {
  return (
    process.env.MY_EVENT_SECRET ||
    process.env.JWT_SECRET ||
    'dev-my-event-secret'
  );
}

function sign(purpose: string, payload: string): string {
  return createHmac('sha256', secret())
    .update(`${purpose}:${payload}`)
    .digest('base64url')
    .slice(0, 22);
}

function sameSig(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Personal My Event link token: "<attendee id>.<expiry day, base 36>.<signature>".
 * Signed, so it needs no table, cannot be forged from an id, and stops
 * working after MY_EVENT_LINK_DAYS.
 */
export function attendeeToken(attendeeId: string, now = new Date()): string {
  const expDay = Math.floor(now.getTime() / DAY_MS) + MY_EVENT_LINK_DAYS;
  const payload = `${attendeeId.toLowerCase()}.${expDay.toString(36)}`;
  return `${payload}.${sign('my-event', payload)}`;
}

/** The attendee id, or null when the token is malformed, forged or expired. */
export function verifyAttendeeToken(
  token: string,
  now = new Date(),
): string | null {
  const m = new RegExp(
    `^(${UUID})\\.([0-9a-z]{1,8})\\.([A-Za-z0-9_-]{22})$`,
  ).exec(token || '');
  if (!m) return null;
  const payload = `${m[1]}.${m[2]}`;
  if (!sameSig(sign('my-event', payload), m[3])) return null;
  const expDay = parseInt(m[2], 36);
  return Math.floor(now.getTime() / DAY_MS) <= expDay ? m[1] : null;
}

export function myEventUrl(attendeeId: string): string {
  return `${siteOrigin()}/me/${attendeeToken(attendeeId)}`;
}

// ---------------------------------------------------------------- passwords

/** How long a "reset your password" link works. */
export const PASSWORD_RESET_MINUTES = 60;
export const MIN_PASSWORD_LENGTH = 8;
/** bcrypt only reads the first 72 bytes. */
export const MAX_PASSWORD_LENGTH = 72;

const MINUTE_MS = 60_000;

/** A short fingerprint of the current hash: a new password retires old reset links. */
function passwordVersion(passwordHash: string | null): string {
  return createHmac('sha256', secret())
    .update(`pw-version:${passwordHash ?? 'none'}`)
    .digest('base64url')
    .slice(0, 10);
}

/**
 * Reset link token: "<attendee id>.<expiry minute, base 36>.<password version>.<signature>".
 * Single use in practice: once the password changes, the version no longer
 * matches, so the link stops working. No table needed.
 */
export function passwordResetToken(
  attendeeId: string,
  passwordHash: string | null,
  now = new Date(),
): string {
  const exp = Math.floor(now.getTime() / MINUTE_MS) + PASSWORD_RESET_MINUTES;
  const payload = `${attendeeId.toLowerCase()}.${exp.toString(36)}.${passwordVersion(passwordHash)}`;
  return `${payload}.${sign('pw-reset', payload)}`;
}

/**
 * The attendee id and the password version the token was issued for, or null
 * when it is malformed, forged or expired. The caller compares the version
 * with the attendee's current hash.
 */
export function readPasswordResetToken(
  token: string,
  now = new Date(),
): { attendeeId: string; version: string } | null {
  const m = new RegExp(
    `^(${UUID})\\.([0-9a-z]{1,10})\\.([A-Za-z0-9_-]{10})\\.([A-Za-z0-9_-]{22})$`,
  ).exec(token || '');
  if (!m) return null;
  const payload = `${m[1]}.${m[2]}.${m[3]}`;
  if (!sameSig(sign('pw-reset', payload), m[4])) return null;
  if (Math.floor(now.getTime() / MINUTE_MS) > parseInt(m[2], 36)) return null;
  return { attendeeId: m[1], version: m[3] };
}

export function resetTokenMatches(
  version: string,
  passwordHash: string | null,
): boolean {
  return sameSig(version, passwordVersion(passwordHash));
}

export function passwordResetUrl(token: string): string {
  return `${siteOrigin()}/me/reset/${token}`;
}

/** Plain-words problem with a new password, or null when it is fine. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH)
    return `Use at least ${MIN_PASSWORD_LENGTH} characters`;
  if (Buffer.byteLength(password) > MAX_PASSWORD_LENGTH)
    return `Use at most ${MAX_PASSWORD_LENGTH} characters`;
  if (!password.trim()) return 'The password cannot be only spaces';
  return null;
}

/** Booth station code: "<action id>.<signature>". Printed as a QR at the booth. */
export function stationCode(actionId: string): string {
  const id = actionId.toLowerCase();
  return `${id}.${sign('station', id)}`;
}

export function verifyStationCode(code: string): string | null {
  const m = new RegExp(`^(${UUID})\\.([A-Za-z0-9_-]{22})$`).exec(code || '');
  if (!m) return null;
  return sameSig(sign('station', m[1]), m[2]) ? m[1] : null;
}

export function stationUrl(actionId: string): string {
  return `${siteOrigin()}/station/${stationCode(actionId)}`;
}

/** Reads a station code from a scanned station QR: the full URL or the bare code. */
export function stationCodeFrom(scanned: string): string {
  const raw = (scanned || '').trim();
  const m = /\/station\/([^/?#\s]+)/.exec(raw);
  return m ? decodeURIComponent(m[1]) : raw;
}

// --------------------------------------------------------- attendee history

export interface ActivityRow {
  kind: string;
  result: string;
  occurred_at: Date | string;
  metadata: Record<string, unknown> | null;
  action_name?: string | null;
  voided?: boolean;
}

export interface PublicEntry {
  kind: string;
  at: Date | string;
  text: string;
}

const STATUS_TEXT: Record<string, string> = {
  shortlisted: 'You were selected',
  confirmed: 'Your seat was confirmed',
  attended: 'Marked as attended',
};

/**
 * What an attendee may see of their own history. An allow-list: refused
 * scans, reasons, admin names, deletions and anything organizer-side never
 * reach the attendee. Unknown kinds are dropped.
 */
export function toPublicEntry(row: ActivityRow): PublicEntry | null {
  const m = row.metadata ?? {};
  const at = row.occurred_at;
  if (row.result !== 'accepted' && row.kind !== 'qr_action.form_updated')
    return null;
  switch (row.kind) {
    case 'registration.created':
      return { kind: row.kind, at, text: 'You registered' };
    case 'registration.status_changed': {
      const text = STATUS_TEXT[String(m.to)];
      return text ? { kind: row.kind, at, text } : null;
    }
    case 'registration.acknowledged':
      return { kind: row.kind, at, text: 'You confirmed your spot' };
    case 'checkin.checked_in':
      return { kind: row.kind, at, text: 'Checked in' };
    case 'team.assigned': {
      const n = m.team_number;
      return typeof n === 'number' || typeof n === 'string'
        ? { kind: row.kind, at, text: `Joined team ${n}` }
        : { kind: row.kind, at, text: 'Joined a team' };
    }
    case 'credits.redeemed':
      return { kind: row.kind, at, text: 'Redeemed your cloud credits' };
    case 'exception.approved':
      return {
        kind: row.kind,
        at,
        text: 'Your exception request was approved',
      };
    case 'qr_action.scan': {
      if (row.voided) return null;
      const name = row.action_name ?? (m.action_name as string) ?? 'Activity';
      const points = Number(m.points) || 0;
      const label = m.action_type === 'form' ? `Submitted “${name}”` : name;
      return {
        kind: row.kind,
        at,
        text: points ? `${label} (+${points})` : label,
      };
    }
    case 'qr_action.form_updated': {
      const name = row.action_name ?? (m.action_name as string) ?? 'a form';
      return { kind: row.kind, at, text: `Updated your answers to “${name}”` };
    }
    default:
      return null;
  }
}

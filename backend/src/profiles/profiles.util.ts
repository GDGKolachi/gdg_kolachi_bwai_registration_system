import { utcOffset } from '../online/online.util';

export const POOL_STATES = ['candidate', 'active', 'left'] as const;
export type PoolState = (typeof POOL_STATES)[number];

/** Statuses that hold a seat at the event. */
export const SEATED_STATUSES = ['shortlisted', 'confirmed', 'attended'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date (YYYY-MM-DD) in the events' time zone, which is how event dates are written. */
export function todayInEventZone(
  now = new Date(),
  offset = utcOffset(),
): string {
  const sign = offset.startsWith('-') ? -1 : 1;
  const [h, m] = offset.slice(1).split(':').map(Number);
  const shifted = new Date(now.getTime() + sign * (h * 60 + m) * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** True when the event date is readable and before today. Unreadable dates count as not past. */
export function isPastEvent(
  date: string | null | undefined,
  today: string,
): boolean {
  return !!date && DATE_RE.test(date) && date < today;
}

export interface OutcomeInput {
  status: string;
  checked_in: boolean;
  deleted_at: Date | string | null;
  acknowledgement_expired?: boolean;
}

export type OutcomeKey =
  | 'removed'
  | 'attended'
  | 'not_selected'
  | 'spot_released'
  | 'no_show'
  | 'upcoming'
  | 'waitlisted'
  | 'applied';

export interface Outcome {
  key: OutcomeKey;
  label: string;
}

const LABELS: Record<OutcomeKey, string> = {
  removed: 'Removed',
  attended: 'Attended',
  not_selected: 'Not selected',
  spot_released: 'Spot released',
  no_show: 'No-show',
  upcoming: 'Has a seat',
  waitlisted: 'Never reviewed',
  applied: 'Applied',
};

/**
 * How one registration ended, in one word for the profile. Order matters:
 * a deleted registration is "removed" even if it was checked in, and
 * attendance beats every status.
 */
export function deriveOutcome(
  reg: OutcomeInput,
  eventDate: string | null | undefined,
  today: string,
): Outcome {
  const past = isPastEvent(eventDate, today);
  let key: OutcomeKey;
  if (reg.deleted_at) key = 'removed';
  else if (reg.checked_in || reg.status === 'attended') key = 'attended';
  else if (reg.status === 'rejected') key = 'not_selected';
  else if (reg.acknowledgement_expired) key = 'spot_released';
  else if (SEATED_STATUSES.includes(reg.status))
    key = past ? 'no_show' : 'upcoming';
  else key = past ? 'waitlisted' : 'applied';
  return { key, label: LABELS[key] };
}

export interface ProfileSummary {
  events_registered: number;
  events_attended: number;
  /** Past events where they held a seat. */
  seated_past: number;
  no_shows: number;
  /** attended / seated, over past events only; null with no past seats. */
  show_up_rate: number | null;
}

/** Lifetime figures from each registration's outcome. Removed registrations do not count. */
export function summarize(
  regs: Array<OutcomeInput & { event_date: string | null }>,
  today: string,
): ProfileSummary {
  let registered = 0;
  let attended = 0;
  let seatedPast = 0;
  let noShows = 0;
  for (const r of regs) {
    if (r.deleted_at) continue;
    registered++;
    const outcome = deriveOutcome(r, r.event_date, today).key;
    if (outcome === 'attended') attended++;
    const past = isPastEvent(r.event_date, today);
    if (past && (outcome === 'attended' || outcome === 'no_show')) seatedPast++;
    if (outcome === 'no_show') noShows++;
  }
  return {
    events_registered: registered,
    events_attended: attended,
    seated_past: seatedPast,
    no_shows: noShows,
    show_up_rate: seatedPast
      ? Math.round(((seatedPast - noShows) / seatedPast) * 100) / 100
      : null,
  };
}

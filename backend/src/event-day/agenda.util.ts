import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

/** What a block is, for its icon and colour on the attendee's agenda. */
export const AGENDA_KINDS = [
  'session',
  'activity',
  'talk',
  'break',
  'meal',
  'prayer',
  'deadline',
  'milestone',
] as const;
export type AgendaKind = (typeof AGENDA_KINDS)[number];

export interface AgendaItem {
  id: string;
  /** Wall-clock "HH:MM" on the event's date, in EVENT_UTC_OFFSET. */
  start: string;
  /** 0 for a moment in time, such as a deadline. */
  minutes: number;
  title: string;
  description: string | null;
  kind: AgendaKind;
}

export const MAX_AGENDA_ITEMS = 60;
const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

function bad(message: string): never {
  throw new BadRequestException(message);
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Validates an agenda from the admin editor and sorts it by start time. */
export function normalizeAgenda(input: unknown): AgendaItem[] {
  if (input === null || input === undefined) return [];
  if (!Array.isArray(input)) bad('agenda must be a list');
  if (input.length > MAX_AGENDA_ITEMS) {
    bad(`An agenda can have at most ${MAX_AGENDA_ITEMS} items`);
  }
  const seen = new Set<string>();
  const items = (input as Array<Record<string, unknown>>).map((raw, i) => {
    const row = `Row ${i + 1}`;
    const start = typeof raw?.start === 'string' ? raw.start.trim() : '';
    const m = TIME_RE.exec(start);
    if (!m) bad(`${row}: start must be a time like 09:30`);
    const minutes = Number(raw.minutes ?? 0);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 24 * 60) {
      bad(`${row}: minutes must be a whole number from 0 to 1440`);
    }
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title) bad(`${row}: a title is required`);
    if (title.length > 120) bad(`${row}: title is too long (120 max)`);
    const description =
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim()
        : null;
    if (description && description.length > 600) {
      bad(`${row}: description is too long (600 max)`);
    }
    const kind = (AGENDA_KINDS as readonly string[]).includes(
      raw.kind as string,
    )
      ? (raw.kind as AgendaKind)
      : 'session';
    let id =
      typeof raw.id === 'string' && /^[\w-]{4,40}$/.test(raw.id)
        ? raw.id
        : randomBytes(5).toString('hex');
    if (seen.has(id)) id = randomBytes(5).toString('hex');
    seen.add(id);
    return {
      id,
      start: `${m[1].padStart(2, '0')}:${m[2]}`,
      minutes,
      title,
      description,
      kind,
    };
  });
  return items.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
}

/**
 * Adds absolute start and end instants for an event date ("2026-12-05")
 * read in the event's UTC offset, so phones in any zone agree on "now".
 */
export function withTimes(
  items: AgendaItem[] | null | undefined,
  date: string,
  offset: string,
) {
  if (!items?.length || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return [];
  return items.map((it) => {
    const starts = new Date(`${date}T${it.start}:00${offset}`);
    return {
      ...it,
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + it.minutes * 60_000).toISOString(),
    };
  });
}

// Agenda helpers shared by the admin editor and the attendee's My Event page.
// Kinds mirror backend/src/event-day/agenda.util.ts.

export const AGENDA_KINDS = [
  { value: 'session', label: 'Session', icon: '●', tone: 'blue' },
  { value: 'activity', label: 'Activity', icon: '◆', tone: 'green' },
  { value: 'talk', label: 'Talk', icon: '🎤', tone: 'blue' },
  { value: 'break', label: 'Break', icon: '☕', tone: 'slate' },
  { value: 'meal', label: 'Meal', icon: '🍽', tone: 'slate' },
  { value: 'prayer', label: 'Prayer', icon: '🕌', tone: 'slate' },
  { value: 'deadline', label: 'Deadline', icon: '⏰', tone: 'red' },
  { value: 'milestone', label: 'Milestone', icon: '★', tone: 'yellow' },
];
export const KIND = Object.fromEntries(AGENDA_KINDS.map((k) => [k.value, k]));

export const TONE = {
  blue: { dot: 'bg-gdg-blue', chip: 'bg-gdg-blue/10 text-gdg-blue', ring: 'ring-gdg-blue/30' },
  green: { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800', ring: 'ring-emerald-300' },
  slate: { dot: 'bg-slate-400', chip: 'bg-slate-100 text-slate-600', ring: 'ring-slate-200' },
  red: { dot: 'bg-rose-500', chip: 'bg-rose-50 text-rose-800', ring: 'ring-rose-300' },
  yellow: { dot: 'bg-amber-400', chip: 'bg-amber-50 text-amber-900', ring: 'ring-amber-300' },
};
export const toneOf = (kind) => TONE[KIND[kind]?.tone ?? 'blue'];

const KIND_WORDS = [
  ['deadline', /\b(due|deadline|submit|submission)\b/],
  ['prayer', /\b(zuhr|zohr|asr|maghrib|isha|fajr|prayer|namaz)\b/],
  ['meal', /\b(lunch|dinner|breakfast|tea|snacks?|iftar)\b/],
  ['break', /\bbreak\b/],
  ['milestone', /\b(results?|prizes?|closing|close|photo)\b/],
  ['talk', /\b(talk|keynote|panel|fireside)\b/],
  ['activity', /\b(ice ?breaker|activity|game|walk|bingo|networking)\b/],
];

/**
 * A best guess at the kind from the block's title, for pasted agendas. The
 * description is ignored ("Asr break as needed" inside a build block is not
 * a prayer block); when the title has several, the earliest word wins, so
 * "Lunch and Zuhr" is a meal and "Maghrib and tea" a prayer.
 */
export function guessKind(title = '') {
  const t = title.toLowerCase();
  let best = null;
  for (const [kind, re] of KIND_WORDS) {
    const m = re.exec(t);
    if (m && (!best || m.index < best.index)) best = { kind, index: m.index };
  }
  return best?.kind ?? 'session';
}

/**
 * Reads an agenda pasted from a table (Google Docs, Sheets, Notion): one row
 * per line, columns separated by tabs or "|": time, minutes, title,
 * description. A header row and blank lines are skipped. Times like
 * "9:00", "09:00" or "9:00 AM" are accepted.
 */
export function parseAgendaText(text) {
  const rows = [];
  const skipped = [];
  for (const raw of (text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cols = (line.includes('\t') ? line.split('\t') : line.split('|')).map((c) => c.trim());
    if (cols[0] === '' && cols.length > 1) cols.shift(); // "| 09:00 | 30 | ..." markdown rows
    const time = /^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i.exec(cols[0] || '');
    if (!time) { skipped.push(line); continue; }
    let h = Number(time[1]);
    const ap = time[3]?.toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    const minutes = Number.parseInt(cols[1], 10);
    const hasMinutes = Number.isFinite(minutes) && /^\d+$/.test(cols[1] ?? '');
    const title = (hasMinutes ? cols[2] : cols[1]) || '';
    const description = (hasMinutes ? cols.slice(3) : cols.slice(2)).join(' ').trim();
    if (!title) { skipped.push(line); continue; }
    rows.push({
      start: `${String(h).padStart(2, '0')}:${time[2]}`,
      minutes: hasMinutes ? minutes : 0,
      title,
      description,
      kind: guessKind(title),
    });
  }
  return { rows, skipped };
}

export const endTime = (start, minutes) => {
  const [h, m] = start.split(':').map(Number);
  const t = h * 60 + m + (Number(minutes) || 0);
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** "now", "next" and progress through the day, from items with starts_at/ends_at. */
export function agendaState(items, now) {
  const t = now.getTime();
  const at = (s) => new Date(s).getTime();
  const current = items.filter((i) => i.minutes > 0 && at(i.starts_at) <= t && t < at(i.ends_at));
  const upcoming = items.filter((i) => at(i.starts_at) > t);
  const first = items[0];
  const last = items[items.length - 1];
  const dayStart = first ? at(first.starts_at) : 0;
  const dayEnd = last ? Math.max(at(last.ends_at), at(last.starts_at)) : 0;
  const deadline = items.find((i) => i.kind === 'deadline' && at(i.starts_at) + i.minutes * 60_000 > t) ?? null;
  return {
    current: current[current.length - 1] ?? null,
    next: upcoming[0] ?? null,
    deadline,
    phase: !items.length ? 'none' : t < dayStart ? 'before' : t >= dayEnd ? 'after' : 'during',
    dayProgress: dayEnd > dayStart ? Math.min(1, Math.max(0, (t - dayStart) / (dayEnd - dayStart))) : 0,
  };
}

/** "in 25 min", "in 2 h 5 min", "3 days" */
export function untilText(ms) {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  return `${Math.round(m / 1440)} days`;
}

import { useEffect, useState } from 'react';

/**
 * The clock the page runs on. Ticks every 30 seconds. `?at=13:05` in the URL
 * previews the page at that time on the event's date, for organizers and
 * testers checking how the day will look.
 */
export function useEventClock(eventDate, offset) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const at = new URLSearchParams(window.location.search).get('at');
  if (at && /^\d{1,2}:\d{2}$/.test(at) && eventDate) {
    const [h, m] = at.split(':');
    const preview = new Date(`${eventDate}T${h.padStart(2, '0')}:${m}:00${offset || '+05:00'}`);
    if (!Number.isNaN(preview.getTime())) return { now: preview, preview: at };
  }
  return { now, preview: null };
}

/**
 * The event this page is mostly about: the one asked for in the link when it
 * has a pass, else today's pass, else the next one.
 */
export function focusEvent(events, wantedId) {
  const withPass = events.filter((e) => e.pass);
  if (!withPass.length) return null;
  const wanted = wantedId && withPass.find((e) => e.event.id === wantedId);
  if (wanted) return wanted;
  return [...withPass].sort((a, b) => String(a.event.date).localeCompare(String(b.event.date)))[0];
}

const SEEN_KEY = (eventId) => `my-event:seen-updates:${eventId}`;

/** Announcements newer than the last time this phone opened the Updates tab. */
export function unreadCount(eventId, announcements) {
  let seen = 0;
  try { seen = Number(localStorage.getItem(SEEN_KEY(eventId))) || 0; } catch { /* private mode */ }
  return announcements.filter((a) => new Date(a.at).getTime() > seen).length;
}

export function markUpdatesSeen(eventId) {
  try { localStorage.setItem(SEEN_KEY(eventId), String(Date.now())); } catch { /* private mode */ }
}

const icsDate = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => (s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);

/** A calendar file with every block of the agenda, so phones remind people. */
export function downloadAgendaIcs(entry) {
  const { event, agenda } = entry;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GDG Kolachi//My Event//EN', 'CALSCALE:GREGORIAN'];
  for (const item of agenda) {
    const end = item.minutes > 0 ? item.ends_at : new Date(new Date(item.starts_at).getTime() + 5 * 60_000).toISOString();
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}-${item.id}@gdgkolachi`,
      `DTSTAMP:${icsDate(new Date().toISOString())}`,
      `DTSTART:${icsDate(item.starts_at)}`,
      `DTEND:${icsDate(end)}`,
      `SUMMARY:${icsText(item.title)}`,
      `DESCRIPTION:${icsText([item.description, event.title].filter(Boolean).join('\n'))}`,
      ...(event.venue ? [`LOCATION:${icsText(event.venue)}`] : []),
      ...(item.kind === 'deadline' ? ['BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(item.title)}`, 'END:VALARM'] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-agenda.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { KIND, agendaState, endTime, toneOf, untilText } from '../../../shared/utils/agenda';
import { downloadAgendaIcs } from '../event-day';

// Agenda times are shown as the event's own wall clock ("9:00 AM" in
// Karachi), whatever timezone the phone is set to.
const wall = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const startOf = (item) => wall(item.start);
const endOf = (item) => wall(endTime(item.start, item.minutes));
// Real time, not the preview clock: "posted 5 min ago" is about now.
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const dateText = (date) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date || '')
    ? new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
    : date;

function KindChip({ kind }) {
  const k = KIND[kind] ?? KIND.session;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-semibold ${toneOf(kind).chip}`}>{k.icon} {k.label}</span>;
}

function Announcement({ a }) {
  return (
    <li className={`rounded-xl p-3 text-sm ring-1 ${a.pinned ? 'bg-amber-50 ring-amber-200' : 'bg-white ring-slate-200'}`}>
      <p className="whitespace-pre-line text-slate-800">{a.body}</p>
      <p className="mt-1 text-xs text-slate-500">{a.pinned ? '📌 Pinned · ' : ''}{ago(a.at)}{a.edited ? ' · edited' : ''}</p>
    </li>
  );
}

/** Home tab: what is happening now, what is next, the next deadline, latest news. */
export function TodayTab({ entry, now, onOpen }) {
  const { event, agenda, announcements, team, activities } = entry;
  const s = agendaState(agenda, now);
  const points = activities.reduce((n, a) => n + (a.points || 0), 0);
  const count = activities.reduce((n, a) => n + a.count, 0);
  const first = agenda[0];

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-2xl bg-gdg-blue text-white shadow-sm">
        <div className="px-5 pb-4 pt-5">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{dateText(event.date)}{event.venue ? ` · ${event.venue}` : ''}</p>
          <h2 className="mt-1 text-xl font-bold leading-tight">{event.title}</h2>
          {s.phase === 'before' && first && (
            <p className="mt-2 text-sm opacity-95">Starts in <strong>{untilText(new Date(first.starts_at) - now)}</strong> with {first.title} at {startOf(first)}.</p>
          )}
          {s.phase === 'after' && <p className="mt-2 text-sm opacity-95">That&apos;s a wrap. Thank you for coming!</p>}
          {s.phase === 'none' && <p className="mt-2 text-sm opacity-95">The agenda will appear here closer to the day.</p>}
        </div>
        {s.phase === 'during' && (
          <div className="h-1.5 bg-white/20" aria-label={`${Math.round(s.dayProgress * 100)}% of the day done`}>
            <div className="h-full bg-white/90 transition-all" style={{ width: `${s.dayProgress * 100}%` }} />
          </div>
        )}
      </section>

      {s.current && (
        <section className={`rounded-2xl bg-white p-4 ring-2 ${toneOf(s.current.kind).ring}`} aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700">
              <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" /></span>
              Now
            </span>
            <KindChip kind={s.current.kind} />
          </div>
          <h3 className="mt-1.5 text-lg font-bold text-slate-900">{s.current.title}</h3>
          {s.current.description && <p className="mt-1 text-sm text-slate-600">{s.current.description}</p>}
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-500"
              style={{ width: `${Math.min(100, ((now - new Date(s.current.starts_at)) / (s.current.minutes * 60_000)) * 100)}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{startOf(s.current)}–{endOf(s.current)} · {untilText(new Date(s.current.ends_at) - now)} left</p>
        </section>
      )}

      {s.next && s.next.id !== s.deadline?.id && (
        <button type="button" onClick={() => onOpen('agenda')} className="block w-full rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200 hover:bg-slate-50">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Next · in {untilText(new Date(s.next.starts_at) - now)}</span>
            <KindChip kind={s.next.kind} />
          </div>
          <h3 className="mt-1 font-semibold text-slate-900">{s.next.title}</h3>
          <p className="text-xs text-slate-500">at {startOf(s.next)}{s.next.minutes ? ` · ${s.next.minutes} min` : ''}</p>
        </button>
      )}

      {s.deadline && s.deadline.id !== s.current?.id && (
        <section className="rounded-2xl bg-rose-50 p-4 ring-1 ring-rose-200">
          <p className="text-xs font-bold uppercase tracking-wide text-rose-700">⏰ Next deadline</p>
          <div className="mt-1 flex items-end justify-between gap-3">
            <h3 className="font-semibold text-rose-950">{s.deadline.title}</h3>
            <span className="shrink-0 text-2xl font-bold tabular-nums text-rose-800">{untilText(new Date(s.deadline.starts_at) - now)}</span>
          </div>
          <p className="text-xs text-rose-800/80">Due at {startOf(s.deadline)}</p>
        </section>
      )}

      {announcements.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold text-slate-800">Latest from the organizers</h3>
            <button type="button" className="text-xs font-semibold text-gdg-blue" onClick={() => onOpen('updates')}>See all</button>
          </div>
          <ul className="space-y-2">{announcements.slice(0, 2).map((a) => <Announcement key={a.id} a={a} />)}</ul>
        </section>
      )}

      <section className="grid grid-cols-3 gap-2">
        {team && (
          <div className="col-span-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Your team</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900">Team {team.number}{team.name ? ` · ${team.name}` : ''}</p>
          </div>
        )}
        {!team && event.type_slug === 'hackathon' && (
          <Link to={`/my-team?event=${event.id}`} className="col-span-3 rounded-2xl bg-white p-4 no-underline ring-1 ring-slate-200 hover:bg-slate-50">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Hackathon team</p>
            <p className="mt-0.5 text-sm font-semibold text-gdg-blue">Find my team →</p>
          </Link>
        )}
        {[[points, 'points here'], [count, 'activities'], [null, 'Show pass']].map(([n, label]) =>
          n === null ? (
            <button key={label} type="button" onClick={() => onOpen('pass')} className="rounded-xl bg-white px-3 py-2 text-left ring-1 ring-slate-200 hover:bg-slate-50">
              <div className="text-xl" aria-hidden>🎟</div><div className="text-xs font-semibold text-gdg-blue">{label}</div>
            </button>
          ) : (
            <div key={label} className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
              <div className="text-xl font-bold tabular-nums text-slate-900">{n}</div><div className="text-xs text-slate-500">{label}</div>
            </div>
          ))}
      </section>
    </div>
  );
}

/** The whole day, with what is done, now and next. */
export function AgendaTab({ entry, now }) {
  const { agenda } = entry;
  const s = agendaState(agenda, now);
  const nowRef = useRef(null);
  const [open, setOpen] = useState(null);
  useEffect(() => { nowRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, []);

  if (!agenda.length) {
    return <div className="ui-card p-6 text-center text-sm text-slate-500">The agenda has not been published yet. Check back closer to the day.</div>;
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold text-slate-800">{agenda.length} blocks</h2>
        <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => downloadAgendaIcs(entry)}>Add to calendar</button>
      </div>
      <ol className="relative space-y-2 before:absolute before:bottom-2 before:left-[4.85rem] before:top-2 before:w-px before:bg-slate-200">
        {agenda.map((item) => {
          const start = new Date(item.starts_at);
          const end = new Date(item.ends_at);
          const done = item.minutes > 0 ? end <= now : start <= now;
          const isNow = s.current?.id === item.id;
          const isNext = s.next?.id === item.id;
          const expanded = open === item.id || isNow;
          return (
            <li key={item.id} ref={isNow || (!s.current && isNext) ? nowRef : null}
              className={`relative grid grid-cols-[4.4rem_minmax(0,1fr)] gap-3 ${done && !isNow ? 'opacity-55' : ''}`}>
              <time className="whitespace-nowrap pt-3 text-right text-xs font-semibold tabular-nums text-slate-500">{startOf(item)}</time>
              <span aria-hidden className={`absolute left-[4.6rem] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-white ${isNow ? 'bg-emerald-500' : toneOf(item.kind).dot}`} />
              <button type="button" onClick={() => setOpen(expanded && !isNow ? null : item.id)}
                className={`ml-3 rounded-xl p-3 text-left ring-1 ${isNow ? 'bg-emerald-50 ring-2 ring-emerald-400' : item.kind === 'deadline' ? 'bg-rose-50/60 ring-rose-200' : 'bg-white ring-slate-200'}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-slate-900">{item.title}</span>
                  {isNow && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[0.65rem] font-bold uppercase text-white">Now</span>}
                  {isNext && !isNow && <span className="rounded-full bg-gdg-blue px-2 py-0.5 text-[0.65rem] font-bold uppercase text-white">Next</span>}
                  {done && !isNow && <span className="text-[0.7rem] font-medium text-slate-500">Done</span>}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {KIND[item.kind]?.icon} {item.minutes ? `${startOf(item)}–${endOf(item)} · ${item.minutes} min` : 'Due at this time'}
                </p>
                {expanded && item.description && <p className="mt-1.5 text-sm text-slate-700">{item.description}</p>}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function UpdatesTab({ entry }) {
  const { announcements } = entry;
  if (!announcements.length) {
    return <div className="ui-card p-6 text-center text-sm text-slate-500">No announcements yet. Updates from the organizers appear here during the day.</div>;
  }
  return <ul className="space-y-2">{announcements.map((a) => <Announcement key={a.id} a={a} />)}</ul>;
}

const TABS = [
  ['today', 'Today', '🏠'],
  ['agenda', 'Agenda', '🗓'],
  ['pass', 'Pass', '🎟'],
  ['updates', 'Updates', '📣'],
  ['me', 'Me', '⭐'],
];

/** Bottom bar on phones, a row of tabs on wider screens. */
export function TabBar({ tab, onChange, unread }) {
  return (
    <nav aria-label="My Event"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:static sm:mb-5 sm:rounded-2xl sm:border sm:pb-0">
      <ul className="mx-auto grid max-w-2xl grid-cols-5">
        {TABS.map(([key, label, icon]) => (
          <li key={key}>
            <button type="button" onClick={() => onChange(key)} aria-current={tab === key ? 'page' : undefined}
              className={`relative flex w-full flex-col items-center gap-0.5 py-2 text-[0.7rem] font-semibold ${tab === key ? 'text-gdg-blue' : 'text-slate-500 hover:text-slate-800'}`}>
              <span aria-hidden className="text-lg leading-none">{icon}</span>
              {label}
              {key === 'updates' && unread > 0 && (
                <span className="absolute right-[22%] top-1 min-w-[1.1rem] rounded-full bg-rose-600 px-1 text-[0.65rem] leading-[1.1rem] text-white">{unread}</span>
              )}
              {tab === key && <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-gdg-blue sm:bottom-0 sm:top-auto" />}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { myEventApi, rememberToken } from '../my-event-api';
import BoothScanner from '../components/booth-scanner';
import MyEventRequest from './my-event-request';
import WelcomeSplash from '../components/welcome-splash';
import AccountSection from '../components/account-section';
import { OUTCOME_TEXT } from '../use-my-registrations';
import { AgendaTab, TabBar, TodayTab, UpdatesTab } from '../components/event-day-tabs';
import { focusEvent, markUpdatesSeen, unreadCount, useEventClock } from '../event-day';
import AnswerList from '../../../shared/forms/AnswerList';

const OUTCOME_STYLE = {
  attended: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  upcoming: 'bg-sky-50 text-sky-900 ring-sky-200',
  applied: 'bg-slate-100 text-slate-700 ring-slate-200',
  no_show: 'bg-slate-100 text-slate-600 ring-slate-200',
  spot_released: 'bg-slate-100 text-slate-600 ring-slate-200',
  waitlisted: 'bg-slate-100 text-slate-600 ring-slate-200',
  not_selected: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const dateText = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return date || '';
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
const timeText = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Pass({ entry }) {
  const { event, pass, team } = entry;
  return (
    <article className="ui-card overflow-hidden">
      <div className="bg-gdg-blue px-5 py-4 text-white">
        <div className="text-xs font-semibold opacity-80">{event.type || 'Event'} · {dateText(event.date)}{event.time ? ` · ${event.time}` : ''}</div>
        <h2 className="mt-0.5 text-lg font-bold leading-tight">{event.title}</h2>
        {event.venue && <div className="mt-0.5 text-sm opacity-90">{event.venue}</div>}
      </div>
      {pass.kind === 'qr' ? (
        <div className="flex flex-col items-center gap-2 p-5">
          <img src={pass.qr} alt={`Entry pass for ${event.title}`} className="h-56 w-56 rounded-lg ring-1 ring-slate-200" />
          <p className="text-center text-sm text-slate-600">Show this at the entrance and at booths.</p>
          {team && <p className="text-sm font-semibold text-slate-800">Team {team.number}{team.name ? ` · ${team.name}` : ''}</p>}
        </div>
      ) : (
        <div className="p-5">
          <a href={pass.join_url} className="ui-btn-primary block w-full py-3 text-center no-underline">Check in &amp; join online</a>
          <p className="mt-2 text-center text-xs text-slate-500">Opens 15 minutes before the start.</p>
        </div>
      )}
    </article>
  );
}

/** Forms they sent at one event (feedback, project submissions), with their answers. */
function Submissions({ forms }) {
  if (!forms?.length) return null;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">Your submissions ({forms.length})</summary>
      <ul className="mt-2 space-y-3">
        {forms.map((f) => (
          <li key={f.id} className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{f.name}</p>
                <p className="text-xs text-slate-500">
                  Sent {timeText(f.submitted_at)}{f.updated_at ? ` · edited ${timeText(f.updated_at)}` : ''}
                </p>
              </div>
              {f.edit_path && (
                <Link to={f.edit_path} className="shrink-0 text-xs font-semibold text-gdg-blue">Edit</Link>
              )}
            </div>
            <AnswerList answers={f.answers} compact />
          </li>
        ))}
      </ul>
    </details>
  );
}

function History({ entry }) {
  const { event, outcome, activities, history, team, forms } = entry;
  return (
    <article className="ui-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{event.title}</h3>
          <p className="text-xs text-slate-500">{[event.type, dateText(event.date)].filter(Boolean).join(' · ')}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${OUTCOME_STYLE[outcome.key] ?? OUTCOME_STYLE.applied}`}>
          {OUTCOME_TEXT[outcome.key] ?? outcome.label}
        </span>
      </div>
      {(activities.length > 0 || team) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {team && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">Team {team.number}</span>}
          {activities.map((a) => (
            <span key={a.name} className="rounded-full bg-gdg-blue/10 px-2.5 py-1 text-xs font-medium text-gdg-blue">
              {a.name}{a.count > 1 ? ` ×${a.count}` : ''}{a.points ? ` · ${a.points} pts` : ''}
            </span>
          ))}
        </div>
      )}
      <Submissions forms={forms} />
      {history.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">Timeline ({history.length})</summary>
          <ol className="mt-2 space-y-1">
            {history.map((h, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="text-slate-800">{h.text}</span>
                <time className="shrink-0 whitespace-nowrap text-xs tabular-nums text-slate-400">{timeText(h.at)}</time>
              </li>
            ))}
          </ol>
        </details>
      )}
    </article>
  );
}

/** Lifetime totals and every event's history. */
function MeSection({ data, passes, past }) {
  return (
    <>
      <div className="mb-5 grid grid-cols-3 gap-2">
        {[
          [data.totals.attended, 'events attended'],
          [data.totals.activities, 'activities'],
          [data.totals.points, 'points'],
        ].map(([n, label]) => (
          <div key={label} className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
            <div className="text-xl font-bold tabular-nums text-slate-900">{n}</div>
            <div className="text-xs text-slate-500">{label}</div>
          </div>
        ))}
      </div>
      <section>
        <h2 className="mb-3 px-1 text-sm font-semibold text-slate-800">{passes.length > 0 ? 'Your history' : 'Your events'}</h2>
        <div className="space-y-3">
          {[...passes.filter((e) => e.history.length > 0), ...past].map((e) => <History key={e.event.id} entry={e} />)}
          {data.events.length === 0 && (
            <div className="ui-card p-6 text-center text-sm text-slate-500">
              No events yet. <Link to="/" className="font-semibold text-gdg-blue">See what&apos;s coming up</Link>.
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/**
 * The attendee's own page, opened from the personal link in their email. With
 * a pass for today or later it becomes an event-day app: Today (now, next,
 * deadline, news), Agenda, Pass, Updates and Me. It refreshes every minute.
 */
const TAB_KEYS = ['today', 'agenda', 'pass', 'updates', 'me'];

export default function MyEventPage() {
  const { token } = useParams();
  // "View pass" links open ?tab=pass&event=<id>: that event, on that tab.
  const [search] = useSearchParams();
  const wantedEvent = search.get('event');
  const [scanning, setScanning] = useState(false);
  const [tab, setTab] = useState(() => (TAB_KEYS.includes(search.get('tab')) ? search.get('tab') : 'today'));
  const [welcomed, setWelcomed] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['my-event', token],
    queryFn: () => myEventApi.get(token),
    retry: false,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const focus = data ? focusEvent(data.events, wantedEvent) : null;
  const { now, preview } = useEventClock(focus?.event.date, data?.utc_offset);

  useEffect(() => { if (data) rememberToken(token); }, [data, token]);
  useEffect(() => { if (tab === 'updates' && focus) markUpdatesSeen(focus.event.id); }, [tab, focus, data]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [tab]);

  if (isLoading) return <div className="mx-auto max-w-md py-16 text-center text-sm text-slate-500">Loading your events…</div>;
  if (error) return <MyEventRequest expired={error.response?.status === 404} />;

  // The event the link asked for comes first on the Pass tab.
  const passes = data.events.filter((e) => e.pass)
    .sort((a, b) => Number(b.event.id === wantedEvent) - Number(a.event.id === wantedEvent));
  const past = data.events.filter((e) => !e.pass);
  const first = data.attendee.name.split(/\s+/)[0];
  const refreshAccount = () => refetch();
  const splash = !data.attendee.onboarded && !welcomed && (
    <WelcomeSplash token={token} name={data.attendee.name} pass={focus?.pass ?? null}
      hasPassword={data.attendee.has_password} onDone={() => { setWelcomed(true); refetch(); }} />
  );
  const footer = (
    <>
      <AccountSection token={token} hasPassword={data.attendee.has_password} onChanged={refreshAccount} />
      <p className="mt-6 px-1 text-xs text-slate-400">
        This page is personal. Anyone with the link can see your passes, so please do not share it. The link works for {data.link_valid_days} days;
        after that, <Link to="/me" className="underline">sign in with your email and password</Link>.
      </p>
    </>
  );

  if (!focus) {
    return (
      <div className="mx-auto w-full max-w-2xl px-1 py-4 sm:py-8">
        <h1 className="mb-4 px-1 text-2xl font-bold tracking-tight text-slate-900">Hi {first} 👋</h1>
        <MeSection data={data} passes={passes} past={past} />
        {footer}
        {splash}
      </div>
    );
  }

  const unread = tab === 'updates' ? 0 : unreadCount(focus.event.id, focus.announcements);

  return (
    <div className="mx-auto w-full max-w-2xl px-1 pb-24 pt-4 sm:pb-8 sm:pt-8">
      <header className="mb-4 flex items-center justify-between gap-3 px-1">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Hi {first} 👋</h1>
        <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => setScanning(true)}>Scan a booth</button>
      </header>
      {preview && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
          Preview: showing the page as it looks at {preview} on the event day.
        </p>
      )}

      <TabBar tab={tab} onChange={setTab} unread={unread} />

      {tab === 'today' && <TodayTab entry={focus} now={now} onOpen={setTab} />}
      {tab === 'agenda' && <AgendaTab entry={focus} now={now} />}
      {tab === 'updates' && <UpdatesTab entry={focus} />}
      {tab === 'pass' && (
        <div className="space-y-4">
          {passes.map((e) => <Pass key={e.event.id} entry={e} />)}
          <button type="button" className="ui-btn-primary w-full py-3" onClick={() => setScanning(true)}>Scan a booth code</button>
        </div>
      )}
      {tab === 'me' && (
        <>
          <MeSection data={data} passes={passes} past={past} />
          {footer}
        </>
      )}

      {scanning && <BoothScanner token={token} onRecorded={refetch} onClose={() => setScanning(false)} />}
      {splash}
    </div>
  );
}

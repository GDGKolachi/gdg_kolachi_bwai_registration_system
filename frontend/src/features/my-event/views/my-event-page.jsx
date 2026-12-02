import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { myEventApi, rememberToken } from '../my-event-api';
import BoothScanner from '../components/booth-scanner';
import MyEventRequest from './my-event-request';

const OUTCOME_STYLE = {
  attended: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  upcoming: 'bg-sky-50 text-sky-900 ring-sky-200',
  applied: 'bg-slate-100 text-slate-700 ring-slate-200',
  no_show: 'bg-slate-100 text-slate-600 ring-slate-200',
  spot_released: 'bg-slate-100 text-slate-600 ring-slate-200',
  waitlisted: 'bg-slate-100 text-slate-600 ring-slate-200',
  not_selected: 'bg-slate-100 text-slate-600 ring-slate-200',
};

/** Softer wording than the organizer view: this is the attendee reading about themselves. */
const OUTCOME_TEXT = {
  attended: 'Attended',
  upcoming: 'You have a seat',
  applied: 'Application received',
  no_show: 'Missed',
  spot_released: 'Spot released',
  waitlisted: 'Not selected',
  not_selected: 'Not selected',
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

function History({ entry }) {
  const { event, outcome, activities, history, team } = entry;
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

/** The attendee's own page, opened from the personal link in their email. */
export default function MyEventPage() {
  const { token } = useParams();
  const [scanning, setScanning] = useState(false);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['my-event', token],
    queryFn: () => myEventApi.get(token),
    retry: false,
  });

  useEffect(() => { if (data) rememberToken(token); }, [data, token]);

  if (isLoading) return <div className="mx-auto max-w-md py-16 text-center text-sm text-slate-500">Loading your events…</div>;
  if (error) return <MyEventRequest expired={error.response?.status === 404} />;

  const passes = data.events.filter((e) => e.pass);
  const past = data.events.filter((e) => !e.pass);
  const first = data.attendee.name.split(/\s+/)[0];

  return (
    <div className="mx-auto w-full max-w-2xl px-1 py-4 sm:py-8">
      <header className="mb-6 px-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Hi {first} 👋</h1>
        <div className="mt-3 grid grid-cols-3 gap-2">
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
      </header>

      {passes.length > 0 && (
        <section className="mb-8">
          <div className="mb-3 flex items-center justify-between gap-3 px-1">
            <h2 className="text-sm font-semibold text-slate-800">Your passes</h2>
            <button type="button" className="ui-btn-secondary" onClick={() => setScanning(true)}>Scan a booth code</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {passes.map((e) => <Pass key={e.event.id} entry={e} />)}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 px-1 text-sm font-semibold text-slate-800">
          {passes.length > 0 ? 'Your history' : 'Your events'}
        </h2>
        <div className="space-y-3">
          {[...passes.filter((e) => e.history.length > 0), ...past].map((e) => <History key={e.event.id} entry={e} />)}
          {data.events.length === 0 && (
            <div className="ui-card p-6 text-center text-sm text-slate-500">
              No events yet. <Link to="/" className="font-semibold text-gdg-blue">See what&apos;s coming up</Link>.
            </div>
          )}
        </div>
      </section>

      <p className="mt-8 px-1 text-xs text-slate-400">
        This page is personal. Anyone with the link can see your passes, so please do not share it. It works for {data.link_valid_days} days;
        you can always <Link to="/me" className="underline">ask for a new link</Link>.
      </p>

      {scanning && <BoothScanner token={token} onRecorded={refetch} onClose={() => setScanning(false)} />}
    </div>
  );
}

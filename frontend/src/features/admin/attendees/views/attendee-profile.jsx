import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useCurrentUser } from '../../auth/use-current-user';
import { linkedinUrl, githubUrl } from '../../../../shared/utils/profileUrl';
import { useAddNote, useAttendeeProfile, useProfileViews, useSetMembership } from '../attendees-repository';
import { attendeesApi } from '../attendees-api';
import { POOL_STATE_LABELS, POOL_STATE_STYLES, percent, shortDate, timeOf } from '../attendees-labels';
import EventHistoryCard from '../components/event-history-card';
import PoolDecisionModal from '../components/pool-decision-modal';

const errorText = (err, fallback) => {
  const m = err.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || fallback;
};

function Stat({ value, label, hint }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-100" title={hint}>
      <div className="text-xl font-bold tabular-nums text-slate-900">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}

/**
 * Whether the attendee's GDG Kolachi profile is protected by a password, or
 * can only be opened with the emailed profile link.
 */
function ProfileSecurity({ attendee: a }) {
  const secured = a.has_password;
  return (
    <div
      className={`mt-3 rounded-xl px-3 py-2 text-sm ring-1 ${secured
        ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
        : 'bg-amber-50 text-amber-900 ring-amber-200'}`}
    >
      <p className="font-semibold">{secured ? '🔒 Profile secured' : '⚠️ Profile not secured'}</p>
      <p className="text-xs opacity-80">
        {secured
          ? `Password set${a.password_set_at ? ` ${shortDate(a.password_set_at)}` : ''}. They can sign in with email and password.`
          : 'No password yet: the profile opens only with the emailed profile link (approval email).'}
        {' '}
        {a.onboarded_at ? `Finished first sign-in ${shortDate(a.onboarded_at)}.` : 'Has not signed in yet.'}
      </p>
    </div>
  );
}

/**
 * Emails the attendee their welcome + sign-in email (with their next pass QR),
 * or copies the link, e.g. to send over WhatsApp.
 */
function MyEventLinkButton({ attendeeId }) {
  const { can } = useCurrentUser();
  const [link, setLink] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const { email } = await attendeesApi.sendMyEventLink(attendeeId);
      toast.success(`Sign-in email sent to ${email}`);
    } catch (err) {
      toast.error(errorText(err, 'Could not send the email'));
    } finally {
      setSending(false);
    }
  };
  const copy = async () => {
    try {
      const { url } = await attendeesApi.myEventLink(attendeeId);
      setLink(url);
      await navigator.clipboard.writeText(url);
      toast.success('My Event link copied');
    } catch (err) {
      if (!link) toast.error(errorText(err, 'Could not get the link'));
    }
  };
  return (
    <div className="mt-3">
      {can('communications.send') && (
        <button type="button" className="ui-btn-primary mb-2 w-full" onClick={send} disabled={sending}>
          {sending ? 'Sending…' : 'Email sign-in link & pass'}
        </button>
      )}
      <button type="button" className="ui-btn-secondary w-full" onClick={copy}>Copy My Event link</button>
      {link && (
        <input readOnly aria-label="My Event link" className="ui-input mt-2 text-xs" value={link} onFocus={(e) => e.target.select()} />
      )}
      <p className="mt-1 text-xs text-slate-400">Personal to them: shows their passes and history. Share only with this attendee.</p>
    </div>
  );
}

function NoteForm({ attendeeId, events }) {
  const [body, setBody] = useState('');
  const [eventId, setEventId] = useState('');
  const add = useAddNote();
  const submit = async (e) => {
    e.preventDefault();
    try {
      await add.mutateAsync({ attendeeId, data: { body: body.trim(), event_id: eventId || undefined } });
      setBody('');
      setEventId('');
      toast.success('Note added');
    } catch (err) {
      toast.error(errorText(err, 'Could not add the note'));
    }
  };
  return (
    <form onSubmit={submit} className="space-y-2">
      <label className="sr-only" htmlFor="note-body">New note</label>
      <textarea id="note-body" className="ui-input min-h-20" maxLength={4000} value={body}
        onChange={(e) => setBody(e.target.value)} placeholder="Something other organizers should know" />
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="note-event">About event</label>
        <select id="note-event" className="ui-input" value={eventId} onChange={(e) => setEventId(e.target.value)}>
          <option value="">General note</option>
          {events.map((e) => <option key={e.event.id} value={e.event.id}>{e.event.title}</option>)}
        </select>
        <button type="submit" className="ui-btn-primary shrink-0" disabled={!body.trim() || add.isPending}>Add</button>
      </div>
    </form>
  );
}

/** One attendee across every event: figures, pools, notes, and a card per event. */
export default function AttendeeProfile() {
  const { id } = useParams();
  const { can } = useCurrentUser();
  const isSuper = can('users.manage');
  const canRecommend = can('talent_pools.recommend', 'talent_pools.manage');
  const managesPools = can('talent_pools.manage');
  const { data: p, isLoading, error } = useAttendeeProfile(id);
  const setMembership = useSetMembership();
  const [deciding, setDeciding] = useState(null);
  const [typeFilter, setTypeFilter] = useState('all');
  const [showViews, setShowViews] = useState(false);
  const { data: views } = useProfileViews(id, isSuper && showViews);
  // null until someone toggles: then only the most recent event starts open.
  const [openIds, setOpenIds] = useState(null);
  const isOpen = (eventId) => (openIds ? openIds.has(eventId) : p?.events[0]?.event.id === eventId);
  const toggle = (eventId) => {
    const next = new Set(openIds ?? (p?.events[0] ? [p.events[0].event.id] : []));
    if (next.has(eventId)) next.delete(eventId);
    else next.add(eventId);
    setOpenIds(next);
  };

  const types = useMemo(() => {
    const seen = new Map();
    for (const e of p?.events ?? []) {
      const key = e.event.type_slug || 'other';
      seen.set(key, { key, label: e.event.type || 'Other', count: (seen.get(key)?.count ?? 0) + 1 });
    }
    return [...seen.values()];
  }, [p]);

  if (isLoading) return <div className="ui-card p-8 text-center text-sm text-slate-500">Loading profile…</div>;
  if (error || !p) {
    return (
      <div className="ui-card p-8 text-center text-sm text-slate-500">
        {error?.response?.status === 404 ? 'No such attendee.' : 'Could not load this profile.'}{' '}
        <Link to="/admin/attendees" className="font-semibold text-gdg-blue">Back to attendees</Link>
      </div>
    );
  }

  const { attendee: a, summary: s } = p;
  const events = typeFilter === 'all' ? p.events : p.events.filter((e) => (e.event.type_slug || 'other') === typeFilter);
  const initials = a.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  const decide = async ({ state, reason }) => {
    try {
      await setMembership.mutateAsync({ poolId: deciding.id, attendeeId: a.id, data: { state, reason } });
      toast.success(`${deciding.name}: ${POOL_STATE_LABELS[state].toLowerCase()}`);
      setDeciding(null);
    } catch (err) {
      toast.error(errorText(err, 'Could not save the decision'));
    }
  };

  return (
    <div>
      <Link to="/admin/attendees" className="ui-link-back mb-4 inline-block">← Attendees</Link>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <section className="ui-card p-5">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gdg-blue text-base font-bold text-white" aria-hidden>
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">{a.name}</h1>
                <p className="truncate text-sm text-slate-500">{[a.best_describes_you, a.university_org].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <dl className="mt-4 space-y-1 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Email</dt><dd className="truncate">{a.email}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Phone</dt><dd>{a.phone}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">First seen</dt><dd>{shortDate(s.first_seen_at)}</dd></div>
            </dl>
            <ProfileSecurity attendee={a} />
            <div className="mt-3 flex gap-3 text-sm font-semibold">
              {a.linkedin && <a href={linkedinUrl(a.linkedin)} target="_blank" rel="noreferrer" className="text-gdg-blue">LinkedIn</a>}
              {a.github && <a href={githubUrl(a.github)} target="_blank" rel="noreferrer" className="text-gdg-blue">GitHub</a>}
            </div>
            <MyEventLinkButton attendeeId={a.id} />

            <div className="mt-4 grid grid-cols-2 gap-2">
              <Stat value={s.events_registered} label="Events registered" />
              <Stat value={s.events_attended} label="Attended" />
              <Stat value={percent(s.show_up_rate)} label={`Show-up${s.seated_past ? ` (of ${s.seated_past})` : ''}`}
                hint="Attended ÷ seats held, past events only" />
              <Stat value={s.actions_completed} label={`Actions${s.points ? ` · ${s.points} pts` : ''}`} />
            </div>
            {(s.best_assessment || s.no_shows > 0 || s.teams > 0) && (
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                {s.best_assessment && (
                  <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-900 ring-1 ring-sky-200">
                    Best hiring score {s.best_assessment.score}/{s.best_assessment.max_score}
                  </span>
                )}
                {s.teams > 0 && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                    {s.teams} hackathon team{s.teams > 1 ? 's' : ''}
                  </span>
                )}
                {s.no_shows > 0 && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-900 ring-1 ring-amber-200">
                    {s.no_shows} no-show{s.no_shows > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            )}
          </section>

          <section className="ui-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">Talent pools</h2>
            <ul className="space-y-2">
              {p.pools.map((pool) => (
                <li key={pool.id} className="flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800">{pool.name}</div>
                    {pool.state && pool.reason && <div className="truncate text-xs text-slate-500" title={pool.reason}>{pool.reason}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {pool.state && (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${POOL_STATE_STYLES[pool.state]}`}>
                        {POOL_STATE_LABELS[pool.state]}
                      </span>
                    )}
                    {(managesPools || (canRecommend && !pool.state)) && (
                      <button type="button" className="text-xs font-semibold text-gdg-blue hover:underline" onClick={() => setDeciding(pool)}>
                        {pool.state ? 'Change' : managesPools ? 'Add' : 'Recommend'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {p.pool_history.length > 0 && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-slate-600">Decision history ({p.pool_history.length})</summary>
                <ol className="mt-2 space-y-2">
                  {p.pool_history.map((h, i) => (
                    <li key={i} className="text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{h.pool_name}</span>:{' '}
                      {h.from_state ? `${POOL_STATE_LABELS[h.from_state]} → ` : ''}{POOL_STATE_LABELS[h.to_state]}
                      <div>“{h.reason}”</div>
                      <div className="text-slate-400">{h.decided_by_name ?? 'Unknown'} · {timeOf(h.decided_at)}</div>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </section>

          <section className="ui-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">Organizer notes</h2>
            {can('attendees.notes') && <NoteForm attendeeId={a.id} events={p.events} />}
            <ul className="mt-4 space-y-3">
              {p.notes.map((n) => (
                <li key={n.id} className="text-sm">
                  <p className="whitespace-pre-wrap text-slate-800">{n.body}</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {n.author_name ?? 'Unknown'} · {timeOf(n.created_at)}{n.event_title ? ` · ${n.event_title}` : ''}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-slate-400">Notes and pool decisions are visible to organizers only, never to the attendee.</p>
          </section>

          {isSuper && (
            <section className="ui-card p-5">
              <button type="button" className="text-sm font-semibold text-slate-700" onClick={() => setShowViews((v) => !v)} aria-expanded={showViews}>
                {showViews ? 'Hide' : 'Show'} who viewed this profile
              </button>
              {showViews && (
                <ul className="mt-3 space-y-1 text-xs text-slate-600">
                  {(views ?? []).map((v, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="truncate">{v.admin_name ?? v.admin_email ?? 'Unknown'}</span>
                      <time className="shrink-0 tabular-nums text-slate-400">{timeOf(v.viewed_at)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>

        <main className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by event type">
            {[{ key: 'all', label: 'All events', count: p.events.length }, ...types].map((t) => (
              <button key={t.key} type="button" aria-pressed={typeFilter === t.key} onClick={() => setTypeFilter(t.key)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${
                  typeFilter === t.key ? 'bg-gdg-blue text-white ring-gdg-blue' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                }`}>
                {t.label} ({t.count})
              </button>
            ))}
          </div>
          {events.length > 1 && (
            <div className="mb-2 flex justify-end gap-3 text-xs font-semibold">
              <button type="button" className="text-gdg-blue hover:underline" onClick={() => setOpenIds(new Set(p.events.map((e) => e.event.id)))}>Expand all</button>
              <button type="button" className="text-gdg-blue hover:underline" onClick={() => setOpenIds(new Set())}>Collapse all</button>
            </div>
          )}
          <div className="space-y-4">
            {events.map((e) => (
              <EventHistoryCard key={e.event.id} entry={e} open={isOpen(e.event.id)} onToggle={() => toggle(e.event.id)} />
            ))}
            {events.length === 0 && <div className="ui-card p-8 text-center text-sm text-slate-500">No events.</div>}
          </div>
        </main>
      </div>

      {deciding && (
        <PoolDecisionModal pool={deciding} attendeeName={a.name} busy={setMembership.isPending}
          recommendOnly={!managesPools}
          onSubmit={decide} onClose={() => setDeciding(null)} />
      )}
    </div>
  );
}

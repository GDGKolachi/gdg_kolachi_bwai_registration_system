import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useAdminEvents } from '../../event-management/admin-event-repository';
import { useCurrentUser } from '../../auth/use-current-user';
import { qrActionsApi } from '../qr-actions-api';
import { RESULT_STYLES, typeLabel } from '../qr-actions-constants';
import CreditsScanLine from '../../credits/components/credits-scan-line';

const STORAGE_KEY = 'action-scanner:last-event';
/** The camera reads a code many times a second; ignore the same code for this long. */
const SAME_CODE_COOLDOWN_MS = 4000;

function newScanId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function readStored() {
  try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
}
function writeStored(value) {
  try { localStorage.setItem(STORAGE_KEY, value); } catch { /* private mode */ }
}

const errorText = (err, fallback) => {
  const m = err.response?.data?.message || fallback;
  return Array.isArray(m) ? m.join(', ') : m;
};

const todayIso = () => new Date().toLocaleDateString('en-CA');

/** Today's events first, then upcoming (soonest first), then past (latest first). */
function sortEvents(events) {
  const today = todayIso();
  const rank = (e) => (e.date === today ? 0 : e.date > today ? 1 : 2);
  return [...events].sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 2 ? String(b.date).localeCompare(String(a.date)) : String(a.date).localeCompare(String(b.date))));
}

function Counts({ counts }) {
  if (!counts) return null;
  const mine = counts.limit_per_attendee
    ? `${counts.for_attendee} of ${counts.limit_per_attendee} for this person`
    : `${counts.for_attendee} for this person`;
  return <span>{mine}{counts.capacity ? ` · ${counts.total} of ${counts.capacity} total` : ''}</span>;
}

/**
 * The sheet that slides up after a scan: who it is, and what can be marked
 * for them right now. Until they are checked in, check-in is the only option.
 */
function ActionSheet({ lookup, event, busyId, outcome, onMark, onCheckin, onClose }) {
  const { attendee, needs_checkin: needsCheckin, builtin_checkin: builtin, actions } = lookup;
  const eligible = actions.filter((a) => a.eligible);
  const blocked = actions.filter((a) => !a.eligible);
  const isHackathon = event?.event_type?.slug === 'hackathon';
  const unacknowledged = needsCheckin && !attendee.acknowledged && attendee.status === 'shortlisted';
  const style = outcome ? RESULT_STYLES[outcome.result] ?? RESULT_STYLES.rejected : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="sheet-name">
      <div className="max-h-[85dvh] w-full max-w-lg animate-[sheet-up_180ms_ease-out] overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 sm:hidden" aria-hidden />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="sheet-name" className="truncate text-xl font-bold tracking-tight text-slate-900">{attendee.name}</h2>
            <p className="text-sm text-slate-500">
              {attendee.deleted ? 'Registration deleted' : attendee.checked_in ? 'Checked in' : 'Not checked in yet'} · {attendee.status}
            </p>
          </div>
          <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-sm" onClick={onClose}>Next scan</button>
        </div>

        {outcome && (
          <div className={`mt-4 rounded-2xl p-4 ring-2 ${style.box}`} aria-live="polite">
            <div className="text-xs font-semibold uppercase tracking-wide opacity-80">{style.label}</div>
            <div className="mt-0.5 text-base font-bold">{outcome.name}</div>
            {outcome.reason && <div className="mt-1 text-sm font-medium">{outcome.reason}</div>}
            {outcome.team && <div className="mt-1 text-sm font-semibold">Team {outcome.team}</div>}
            {outcome.credits && (
              <div className="mt-2"><CreditsScanLine status={outcome.credits} registrationId={attendee.registration_id} align="start" /></div>
            )}
          </div>
        )}

        {needsCheckin && (
          <section className="mt-5">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">First scan: check in</h3>
            {unacknowledged && (
              <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                This person never confirmed their spot. Check them in only if there is room.
              </p>
            )}
            {(builtin || isHackathon) && (
              <button type="button" className="ui-btn-primary w-full py-3 text-base" disabled={!!busyId}
                onClick={() => onCheckin(isHackathon)}>
                {busyId === 'checkin' ? 'Checking in…' : isHackathon ? 'Check in & assign a team' : 'Check in'}
              </button>
            )}
          </section>
        )}

        {!(needsCheckin && (builtin || isHackathon)) && (
          <section className="mt-5">
            {!needsCheckin && (
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Mark an activity</h3>
            )}
            {eligible.length > 0 ? (
              <ul className="space-y-2">
                {eligible.map((a) => (
                  <li key={a.id}>
                    <button type="button" disabled={!!busyId} onClick={() => onMark(a)}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-slate-200 transition hover:ring-gdg-blue disabled:opacity-60">
                      <span className="min-w-0">
                        <span className="block font-semibold text-slate-900">{a.name}</span>
                        <span className="block text-xs text-slate-500">{typeLabel(a.type)}{a.points ? ` · +${a.points} pts` : ''} · <Counts counts={a.counts} /></span>
                      </span>
                      <span className="ui-btn-primary shrink-0 !px-3 !py-1.5 text-sm">{busyId === a.id ? 'Marking…' : 'Mark'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">
                {needsCheckin
                  ? 'No check-in is open for this event right now. Ask an organizer to activate the check-in action.'
                  : 'Nothing left to mark for this person right now.'}
              </p>
            )}
            {blocked.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-slate-600">Not available ({blocked.length})</summary>
                <ul className="mt-2 space-y-1.5">
                  {blocked.map((a) => (
                    <li key={a.id} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-slate-600">
                      <span className="min-w-0 truncate">{a.name}</span>
                      <span className="shrink-0 text-right text-xs">{a.reason}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

/**
 * Event-day scanner. Pick the event, scan a pass, and the actions that person
 * can get right now slide up; tap one to mark it. The first scan of anyone is
 * always check-in, which unlocks everything else.
 */
export default function ActionScanner() {
  const { data: rawEvents, isLoading } = useAdminEvents();
  const { eventIds } = useCurrentUser();
  const [eventId, setEventId] = useState(readStored);
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [lookup, setLookup] = useState(null);
  const [lastPass, setLastPass] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [log, setLog] = useState([]);
  const [manual, setManual] = useState('');

  const cameraRef = useRef(null);
  const lastCodeRef = useRef({ text: '', at: 0 });
  const pausedRef = useRef(false);
  const eventIdRef = useRef(eventId);
  eventIdRef.current = eventId;
  pausedRef.current = looking || !!lookup;

  const events = useMemo(() => {
    const list = Array.isArray(rawEvents) ? rawEvents : rawEvents?.data || [];
    const inScope = Array.isArray(eventIds) ? list.filter((e) => eventIds.includes(e.id)) : list;
    return sortEvents(inScope.filter((e) => e.status !== 'disabled'));
  }, [rawEvents, eventIds]);
  const event = events.find((e) => e.id === eventId) || null;

  const find = useCallback(async (qrData) => {
    const id = eventIdRef.current;
    if (!id || pausedRef.current) return;
    pausedRef.current = true;
    setLooking(true);
    setOutcome(null);
    try {
      const res = await qrActionsApi.lookup(id, qrData);
      setLastPass(qrData);
      setLookup(res);
      if (navigator.vibrate) navigator.vibrate(60);
    } catch (err) {
      toast.error(errorText(err, 'Could not read this pass'));
      if (navigator.vibrate) navigator.vibrate([60, 80, 60]);
    } finally {
      setLooking(false);
    }
  }, []);

  const refresh = async () => {
    try { setLookup(await qrActionsApi.lookup(eventId, lastPass)); } catch { /* keep the last view */ }
  };

  const record = (entry) => setLog((prev) => [{ ...entry, at: new Date() }, ...prev].slice(0, 15));

  const mark = async (action) => {
    setBusyId(action.id);
    try {
      const res = await qrActionsApi.scan(action.id, lastPass, newScanId());
      const done = {
        name: res.action?.name ?? action.name,
        result: res.result,
        reason: res.reason,
        credits: res.checkin?.credits ?? null,
      };
      setOutcome(done);
      record({ ...done, attendee: lookup.attendee.name });
      if (navigator.vibrate) navigator.vibrate(res.result === 'accepted' ? 60 : [60, 80, 60]);
      await refresh();
    } catch (err) {
      setOutcome({ name: action.name, result: 'rejected', reason: errorText(err, 'Could not mark this') });
    } finally {
      setBusyId(null);
    }
  };

  const checkin = async (hackathon) => {
    setBusyId('checkin');
    const regId = lookup.attendee.registration_id;
    try {
      const res = hackathon
        ? await qrActionsApi.hackathonCheckin(regId)
        : await qrActionsApi.checkin(regId);
      const done = {
        name: 'Check-in',
        result: 'accepted',
        reason: null,
        team: res.team?.team_number ?? null,
        credits: res.credits?.status ?? null,
      };
      setOutcome(done);
      record({ ...done, attendee: lookup.attendee.name });
      if (navigator.vibrate) navigator.vibrate(60);
      await refresh();
    } catch (err) {
      setOutcome({ name: 'Check-in', result: 'rejected', reason: errorText(err, 'Could not check in') });
    } finally {
      setBusyId(null);
    }
  };

  const closeSheet = () => {
    setLookup(null);
    setOutcome(null);
    lastCodeRef.current = { text: '', at: Date.now() };
  };

  const stopCamera = useCallback(async () => {
    const cam = cameraRef.current;
    cameraRef.current = null;
    setScanning(false);
    if (cam) {
      await cam.stop().catch(() => {});
      try { cam.clear(); } catch { /* already cleared */ }
    }
  }, []);

  const startCamera = async () => {
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      await stopCamera();
      const cam = new Html5Qrcode('action-reader');
      cameraRef.current = cam;
      setScanning(true);
      await cam.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          const now = Date.now();
          const last = lastCodeRef.current;
          if (text === last.text && now - last.at < SAME_CODE_COOLDOWN_MS) return;
          lastCodeRef.current = { text, at: now };
          find(text);
        },
        () => {},
      );
    } catch {
      toast.error('Camera access denied or not available');
      setScanning(false);
    }
  };

  useEffect(() => () => { stopCamera(); }, [stopCamera]);

  // A remembered event that is gone or out of scope is dropped.
  useEffect(() => {
    if (!isLoading && eventId && !events.some((e) => e.id === eventId)) {
      setEventId('');
      stopCamera();
    }
  }, [events, eventId, isLoading, stopCamera]);

  const choose = (id) => {
    setEventId(id);
    writeStored(id);
    closeSheet();
    setLog([]);
    if (!id) stopCamera();
  };

  return (
    <div>
      <div className="admin-page-head">
        <h1>Action scanner</h1>
        <p>Choose the event, then scan a pass. The first scan checks the person in; after that, the activities they can get slide up to mark.</p>
      </div>

      <div className="ui-card mb-6 p-4 sm:p-6">
        <label className="ui-label" htmlFor="scan-event">1. Event</label>
        <select id="scan-event" className="ui-input" value={eventId} onChange={(e) => choose(e.target.value)}>
          <option value="">{isLoading ? 'Loading…' : events.length ? 'Select the event you are scanning for' : 'No events'}</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>{e.title}{e.date ? ` · ${e.date}` : ''}{e.date === todayIso() ? ' (today)' : ''}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div className="ui-card p-4 sm:p-6">
            <p className="ui-label">2. Scan a pass</p>
            <div id="action-reader" className="mx-auto mb-4 w-full max-w-xs overflow-hidden rounded-xl ring-1 ring-slate-200" />
            {looking && <p className="mb-3 text-center text-sm text-slate-500">Looking up…</p>}
            {!scanning ? (
              <button type="button" className="ui-btn-primary w-full py-3" disabled={!event} onClick={startCamera}>
                Start camera
              </button>
            ) : (
              <button type="button" className="ui-btn-danger w-full py-3" onClick={stopCamera}>Stop camera</button>
            )}
          </div>

          <form
            className="ui-card p-4 sm:p-6"
            onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { find(manual.trim()); setManual(''); } }}
          >
            <label className="ui-label" htmlFor="scan-manual">Or type or paste a pass</label>
            <div className="flex gap-2">
              <input id="scan-manual" className="ui-input" value={manual} onChange={(e) => setManual(e.target.value)}
                placeholder="Registration ID or QR text" />
              <button type="submit" className="ui-btn-secondary shrink-0" disabled={!event || looking}>Look up</button>
            </div>
          </form>
        </div>

        <div className="ui-card p-4 sm:p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">This session</h2>
          {log.length === 0 ? (
            <p className="text-sm text-slate-500">{event ? `Ready for ${event.title}.` : 'Choose an event to start.'}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {log.map((entry, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-slate-800">{entry.attendee} · <span className="text-slate-500">{entry.name}</span></span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${RESULT_STYLES[entry.result]?.box ?? ''}`}>
                      {RESULT_STYLES[entry.result]?.label ?? entry.result}
                    </span>
                    <time className="whitespace-nowrap text-xs tabular-nums text-slate-400">
                      {entry.at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                    </time>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {lookup && (
        <ActionSheet lookup={lookup} event={event} busyId={busyId} outcome={outcome}
          onMark={mark} onCheckin={checkin} onClose={closeSheet} />
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useActiveQrActions } from '../qr-actions-repository';
import { qrActionsApi } from '../qr-actions-api';
import { RESULT_STYLES, typeLabel } from '../qr-actions-constants';

const STORAGE_KEY = 'action-scanner:last-action';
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

/**
 * Event-day scanner for configured QR actions. A volunteer picks the action
 * for their station, keeps the camera on, and gets an immediate
 * accepted / already done / not allowed answer for every pass.
 */
export default function ActionScanner() {
  const { data: active, isLoading } = useActiveQrActions();
  const [actionId, setActionId] = useState(readStored);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState(null);
  const [log, setLog] = useState([]);
  const [manual, setManual] = useState('');

  const cameraRef = useRef(null);
  const lastCodeRef = useRef({ text: '', at: 0 });
  const busyRef = useRef(false);
  const actionIdRef = useRef(actionId);
  actionIdRef.current = actionId;

  const actions = useMemo(() => active ?? [], [active]);
  const selected = actions.find((a) => a.id === actionId) || null;

  // Group the picker by event.
  const groups = useMemo(() => {
    const map = new Map();
    for (const a of actions) {
      if (!map.has(a.event_id)) map.set(a.event_id, { title: a.event_title, items: [] });
      map.get(a.event_id).items.push(a);
    }
    return [...map.values()];
  }, [actions]);

  const submit = useCallback(async (qrData) => {
    const id = actionIdRef.current;
    if (!id || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await qrActionsApi.scan(id, qrData, newScanId());
      setLatest(res);
      setLog((prev) => [{ ...res, at: new Date() }, ...prev].slice(0, 12));
      if (navigator.vibrate) navigator.vibrate(res.result === 'accepted' ? 60 : [60, 80, 60]);
    } catch (err) {
      const message = err.response?.data?.message || 'Scan failed';
      setLatest({ result: 'rejected', reason: Array.isArray(message) ? message.join(', ') : message, attendee: null });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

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
          submit(text);
        },
        () => {},
      );
    } catch {
      toast.error('Camera access denied or not available');
      setScanning(false);
    }
  };

  useEffect(() => () => { stopCamera(); }, [stopCamera]);

  // If the chosen action stops being active (paused, archived), drop it.
  useEffect(() => {
    if (!isLoading && actionId && !actions.some((a) => a.id === actionId)) {
      setActionId('');
      stopCamera();
    }
  }, [actions, actionId, isLoading, stopCamera]);

  const choose = (id) => {
    setActionId(id);
    writeStored(id);
    setLatest(null);
    lastCodeRef.current = { text: '', at: 0 };
  };

  const style = latest ? RESULT_STYLES[latest.result] ?? RESULT_STYLES.rejected : null;

  return (
    <div>
      <div className="admin-page-head">
        <h1>Action scanner</h1>
        <p>Pick the action for your station, start the camera, and scan attendee passes one after another.</p>
      </div>

      <div className="ui-card mb-6 p-4 sm:p-6">
        <label className="ui-label" htmlFor="scan-action">Action</label>
        <select id="scan-action" className="ui-input" value={actionId} onChange={(e) => choose(e.target.value)}>
          <option value="">{isLoading ? 'Loading…' : actions.length ? 'Select an action' : 'No active actions'}</option>
          {groups.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.items.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({typeLabel(a.type)})</option>
              ))}
            </optgroup>
          ))}
        </select>
        {!isLoading && actions.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">An organizer needs to activate an action under QR actions first.</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div className="ui-card p-4 sm:p-6">
            <div id="action-reader" className="mx-auto mb-4 w-full max-w-xs overflow-hidden rounded-xl ring-1 ring-slate-200" />
            {!scanning ? (
              <button type="button" className="ui-btn-primary w-full py-3" disabled={!selected} onClick={startCamera}>
                Start camera
              </button>
            ) : (
              <button type="button" className="ui-btn-danger w-full py-3" onClick={stopCamera}>Stop camera</button>
            )}
          </div>

          <form
            className="ui-card p-4 sm:p-6"
            onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { submit(manual.trim()); setManual(''); } }}
          >
            <label className="ui-label" htmlFor="scan-manual">Type or paste a pass</label>
            <div className="flex gap-2">
              <input id="scan-manual" className="ui-input" value={manual} onChange={(e) => setManual(e.target.value)}
                placeholder="Registration ID or QR text" />
              <button type="submit" className="ui-btn-secondary shrink-0" disabled={!selected || busy}>Submit</button>
            </div>
          </form>
        </div>

        <div className="space-y-6">
          <div aria-live="polite">
            {busy && !latest && (
              <div className="ui-card p-8 text-center text-sm text-slate-500">Checking…</div>
            )}
            {latest ? (
              <div className={`rounded-2xl p-6 ring-2 ${style.box}`}>
                <div className="text-sm font-semibold uppercase tracking-wide opacity-80">{style.label}</div>
                <div className="mt-1 text-2xl font-bold tracking-tight">
                  {latest.attendee?.name ?? 'Unknown pass'}
                </div>
                {latest.reason && <div className="mt-2 text-base font-medium">{latest.reason}</div>}
                {latest.counts && (
                  <div className="mt-3 text-sm opacity-80">
                    {latest.counts.limit_per_attendee
                      ? `${latest.counts.for_attendee} of ${latest.counts.limit_per_attendee} for this person`
                      : `${latest.counts.for_attendee} for this person`}
                    {latest.counts.capacity ? ` · ${latest.counts.total} of ${latest.counts.capacity} total` : ''}
                  </div>
                )}
                {latest.checkin?.status === 'attended' && (
                  <div className="mt-2 text-sm font-semibold">Checked in</div>
                )}
              </div>
            ) : (
              !busy && (
                <div className="ui-card flex min-h-[12rem] items-center justify-center p-6 text-center text-sm text-slate-500">
                  {selected ? `Ready: ${selected.name}` : 'Select an action to start'}
                </div>
              )
            )}
          </div>

          {log.length > 0 && (
            <div className="ui-card p-4 sm:p-6">
              <h2 className="mb-3 text-sm font-semibold text-slate-800">This session</h2>
              <ul className="divide-y divide-slate-100 text-sm">
                {log.map((entry, i) => (
                  <li key={`${entry.entry_id ?? 'x'}-${i}`} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate text-slate-800">{entry.attendee?.name ?? 'Unknown pass'}</span>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

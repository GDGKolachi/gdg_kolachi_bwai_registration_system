import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { myEventApi, newScanId, scanMessage, stationCodeFrom } from '../my-event-api';

const STYLE = {
  accepted: 'bg-emerald-50 text-emerald-950 ring-emerald-300',
  duplicate: 'bg-amber-50 text-amber-950 ring-amber-300',
  rejected: 'bg-rose-50 text-rose-950 ring-rose-300',
};

/**
 * Scans a booth's station QR from inside My Event, for phones whose camera
 * app does not open links. Records the activity for the signed-in attendee.
 */
export default function BoothScanner({ token, onRecorded, onClose }) {
  const [state, setState] = useState('starting');
  const [result, setResult] = useState(null);
  const camRef = useRef(null);
  const busyRef = useRef(false);
  const navigate = useNavigate();

  const stop = useCallback(async () => {
    const cam = camRef.current;
    camRef.current = null;
    if (cam) {
      await cam.stop().catch(() => {});
      try { cam.clear(); } catch { /* already cleared */ }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;
        const cam = new Html5Qrcode('booth-reader');
        camRef.current = cam;
        await cam.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (text) => {
            if (busyRef.current) return;
            busyRef.current = true;
            await stop();
            setState('sending');
            const code = stationCodeFrom(text);
            // A form station is filled in, not just scanned: open its page.
            // If the lookup fails, the scan below reports why.
            const station = await myEventApi.station(code).catch(() => null);
            if (cancelled) return;
            if (station?.type === 'form') {
              navigate(`/station/${encodeURIComponent(code)}`);
              return;
            }
            try {
              const res = await myEventApi.scanStation(token, code, newScanId());
              setResult(res);
              if (res.result === 'accepted') onRecorded?.();
            } catch (err) {
              setResult({ result: 'rejected', reason: err.response?.data?.message || 'That is not a booth code.' });
            }
            setState('done');
          },
          () => {},
        );
        if (!cancelled) setState('scanning');
      } catch {
        if (!cancelled) setState('no-camera');
      }
    })();
    return () => { cancelled = true; stop(); };
  }, [token, stop, onRecorded, navigate]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4" role="presentation" onClick={onClose}>
      <div className="ui-card w-full max-w-sm rounded-b-none rounded-t-2xl p-5 shadow-2xl sm:rounded-2xl" role="dialog" aria-modal="true"
        aria-label="Scan a booth code" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold tracking-tight text-slate-900">Scan a booth code</h2>
        <p className="mt-1 text-sm text-slate-600">Point your camera at the QR code on the booth sign.</p>
        <div id="booth-reader" className={`mt-4 overflow-hidden rounded-xl ring-1 ring-slate-200 ${state === 'scanning' || state === 'starting' ? '' : 'hidden'}`} />
        {state === 'no-camera' && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            Could not open the camera. You can also scan the booth code with your phone&apos;s camera app.
          </p>
        )}
        {state === 'sending' && <p className="mt-4 text-sm text-slate-500">Recording…</p>}
        {result && (
          <div className={`mt-4 rounded-xl p-4 text-base font-semibold ring-2 ${STYLE[result.result] ?? STYLE.rejected}`} role="status">
            {result.activity ? scanMessage(result) : result.reason}
          </div>
        )}
        <button type="button" className="ui-btn-secondary mt-4 w-full" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

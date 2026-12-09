import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { qrActionsApi } from '../qr-actions-api';
import toast from 'react-hot-toast';
import { useQrAction, useQrActionScans, useVoidScan } from '../qr-actions-repository';
import { RESULT_STYLES } from '../qr-actions-constants';

const when = (iso) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const CHANGE_LABELS = { created: 'Created', edited: 'Edited', state: 'State' };

function VoidForm({ entryId, isCheckin, onDone }) {
  const [reason, setReason] = useState('');
  const voidScan = useVoidScan();
  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await voidScan.mutateAsync({ entryId, reason });
      const more = res?.also_voided ? ` and ${res.also_voided} later scan${res.also_voided > 1 ? 's' : ''}` : '';
      toast.success(`Scan${more} voided${res?.checkin_undone ? '; check-in undone' : ''}`);
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not void the scan');
    }
  };
  return (
    <form onSubmit={submit} className="mt-2">
      {isCheckin && (
        <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
          Voiding a check-in also voids this person&apos;s other scans at the event and undoes their check-in.
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
      <input className="ui-input" required minLength={3} maxLength={500} value={reason}
        onChange={(e) => setReason(e.target.value)} placeholder="Why is this scan wrong?"
        aria-label="Reason for voiding" autoFocus />
      <div className="flex gap-2">
        <button type="submit" className="ui-btn-danger" disabled={voidScan.isPending}>Void</button>
        <button type="button" className="ui-btn-secondary" onClick={onDone}>Cancel</button>
      </div>
      </div>
    </form>
  );
}

/** The printable QR attendees scan to record this action themselves. */
function StationQr({ actionId, isForm }) {
  const { data } = useQuery({
    queryKey: ['qr-actions', 'station', actionId],
    queryFn: () => qrActionsApi.station(actionId),
  });
  if (!data) return null;
  const file = `station-${data.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  return (
    <div className="mt-5 rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <h3 className="text-sm font-semibold text-slate-800">{isForm ? 'Form QR' : 'Station QR for self-scan'}</h3>
      <div className="mt-2 flex items-center gap-3">
        <img src={data.qr_data_url} alt={`Station QR for ${data.name}`} className="h-28 w-28 shrink-0 rounded ring-1 ring-slate-200" />
        <div className="min-w-0 text-xs text-slate-500">
          <p>
            {isForm
              ? 'Show this on a screen or print it. Attendees scan it with their phone camera to open the form. You can also share the link.'
              : 'Print this at the booth. Attendees scan it with their phone camera.'}
          </p>
          <a href={data.qr_data_url} download={file} className="mt-2 inline-block font-semibold text-gdg-blue">Download PNG</a>
          {isForm && (
            <button type="button" className="ml-3 mt-2 font-semibold text-gdg-blue"
              onClick={() => navigator.clipboard?.writeText(data.url).then(() => toast.success('Form link copied'))}>
              Copy link
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Counts, version history and recent scans for one action, with void for organizers. */
export default function ActionDetailPanel({ actionId }) {
  const { data: action, isLoading } = useQrAction(actionId);
  const { data: scans } = useQrActionScans(actionId);
  const [voiding, setVoiding] = useState(null);

  if (isLoading || !action) {
    return <div className="px-4 py-6 text-sm text-slate-500">Loading…</div>;
  }

  return (
    <div className="grid gap-6 border-t border-slate-100 bg-slate-50/60 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="min-w-0">
        <div className="grid grid-cols-3 gap-2">
          {[
            ['Accepted', action.counts.accepted],
            ['People', action.counts.people],
            ['Attempts', action.counts.attempts],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
              <div className="text-lg font-bold tabular-nums text-slate-900">{value}</div>
              <div className="text-xs text-slate-500">{label}</div>
            </div>
          ))}
        </div>
        {action.type === 'form' && (
          <Link to={`/admin/submissions?event=${action.event_id}&form=${action.id}`}
            className="ui-btn-primary mt-4 block text-center no-underline">
            View {action.counts.accepted} response{action.counts.accepted === 1 ? '' : 's'}
          </Link>
        )}
        {action.rules?.self_scan && <StationQr actionId={action.id} isForm={action.type === 'form'} />}
        <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-800">History</h3>
        <ol className="space-y-1.5 text-sm">
          {[...action.history].reverse().map((h, i) => (
            <li key={i} className="flex justify-between gap-3 text-slate-600">
              <span>
                <span className="font-medium text-slate-800">v{h.version}</span>{' '}
                {CHANGE_LABELS[h.change] ?? h.change}
                {h.change === 'state' ? `: ${h.snapshot.state}` : ''}
              </span>
              <time className="shrink-0 whitespace-nowrap text-slate-400">{when(h.changed_at)}</time>
            </li>
          ))}
        </ol>
      </div>

      <div className="min-w-0">
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Recent scans</h3>
        {!scans?.length ? (
          <p className="text-sm text-slate-500">No scans yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200/70 rounded-xl bg-white ring-1 ring-slate-200">
            {scans.map((s) => (
              <li key={s.id} className="px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`truncate font-medium ${s.voided ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                      {s.attendee_name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {when(s.occurred_at)} · v{s.action_version}
                      {s.actor_type === 'attendee' ? ' · self-scan' : s.scanned_by_name ? ` · by ${s.scanned_by_name}` : ''}
                      {s.reason ? ` · ${s.reason}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${RESULT_STYLES[s.result]?.box ?? ''}`}>
                      {s.voided ? 'Voided' : RESULT_STYLES[s.result]?.label ?? s.result}
                    </span>
                    {s.result === 'accepted' && !s.voided && voiding !== s.id && (
                      <button type="button" className="text-xs font-semibold text-rose-700 hover:underline"
                        onClick={() => setVoiding(s.id)}>
                        Void
                      </button>
                    )}
                  </div>
                </div>
                {voiding === s.id && <VoidForm entryId={s.id} isCheckin={action.type === 'check_in'} onDone={() => setVoiding(null)} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

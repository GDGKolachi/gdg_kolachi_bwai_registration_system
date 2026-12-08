import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { myEventApi, newScanId, rememberedToken, scanMessage } from '../my-event-api';
import StationForm from '../components/station-form';

const STYLE = {
  accepted: 'bg-emerald-50 text-emerald-950 ring-emerald-300',
  duplicate: 'bg-amber-50 text-amber-950 ring-amber-300',
  rejected: 'bg-rose-50 text-rose-950 ring-rose-300',
};

/** Why a station is not taking scans, in the attendee's terms. */
function closedCopy(station) {
  if (station.type === 'form') {
    if (station.state === 'draft') return { title: 'Not open yet', body: 'This form has not opened. Check back later in the event.' };
    if (station.state === 'paused') return { title: 'Paused for a moment', body: 'This form is paused for now. Try again in a few minutes.' };
    return { title: 'This form is closed', body: 'It is no longer taking responses. Thanks!' };
  }
  if (station.state === 'paused') {
    return {
      title: 'Paused for a moment',
      body: 'This booth has paused scans for now. Try again in a few minutes, or ask someone at the booth.',
    };
  }
  if (station.state === 'draft') {
    return { title: 'Not open yet', body: 'This activity has not started. Check back later in the event.' };
  }
  if (station.state === 'archived') {
    return { title: 'This activity has ended', body: 'Scans are closed here. Thanks for stopping by.' };
  }
  return {
    title: 'Scanned at the booth',
    body: 'This one is recorded by a volunteer. Show them the pass on your My Event page.',
  };
}

/**
 * Opened when an attendee points their phone camera at a booth's station QR.
 * Uses the My Event link remembered on this phone to know who they are.
 */
export default function StationPage() {
  const { code } = useParams();
  const token = rememberedToken();
  const [scanId] = useState(newScanId);
  const { data: station, isLoading, error } = useQuery({
    queryKey: ['station', code],
    queryFn: () => myEventApi.station(code),
    retry: false,
  });
  const record = useMutation({ mutationFn: () => myEventApi.scanStation(token, code, scanId) });

  const result = record.data;
  const failure = record.error?.response?.data?.message;

  return (
    <div className={`mx-auto w-full ${station?.type === 'form' && station.open ? 'max-w-2xl' : 'max-w-md'} px-1 py-8 sm:py-14`}>
      {isLoading ? (
        <p className="text-center text-sm text-slate-500">Loading…</p>
      ) : error ? (
        <div className="ui-card p-6 text-center">
          <h1 className="text-lg font-bold text-slate-900">Station not found</h1>
          <p className="mt-1 text-sm text-slate-600">This code is not valid or the station was removed.</p>
        </div>
      ) : (
        <div className="ui-card p-6 text-center">
          <p className="text-xs font-semibold text-slate-500">{station.event_title}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{station.name}</h1>
          {station.description && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{station.description}</p>}

          {!station.open ? (
            <div className="mt-5 rounded-xl bg-amber-50 p-4 text-amber-950 ring-2 ring-amber-300" role="status">
              <p className="text-base font-semibold">{closedCopy(station).title}</p>
              <p className="mt-1 text-sm">{closedCopy(station).body}</p>
            </div>
          ) : !token ? (
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <p>Sign in to your GDG Kolachi profile on this phone to {station.type === 'form' ? 'fill this form' : 'record your visit'}.</p>
              <Link to={`/me?next=${encodeURIComponent(`/station/${code}`)}`} className="ui-btn-primary block py-3 no-underline">Sign in</Link>
            </div>
          ) : station.type === 'form' ? (
            <StationForm station={station} code={code} token={token} />
          ) : result || failure ? (
            <div className={`mt-5 rounded-xl p-4 text-base font-semibold ring-2 ${STYLE[result?.result] ?? STYLE.rejected}`} role="status">
              {result ? scanMessage(result) : failure}
            </div>
          ) : (
            <button type="button" className="ui-btn-primary mt-5 w-full py-3 text-base" disabled={record.isPending}
              onClick={() => record.mutate()}>
              {record.isPending ? 'Recording…' : 'Record my visit'}
            </button>
          )}

          {token && (
            <Link to={`/me/${token}`} className="mt-5 inline-block text-sm font-semibold text-gdg-blue">Back to My Event</Link>
          )}
        </div>
      )}
    </div>
  );
}

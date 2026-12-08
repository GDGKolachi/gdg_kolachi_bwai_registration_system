import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import FormRenderer from '../../../shared/forms/FormRenderer';
import AnswerList from '../../../shared/forms/AnswerList';
import { answerProblem, answersToValues } from '../../../shared/forms/form-schema';
import { apiMessage, myEventApi, newScanId } from '../my-event-api';

const when = (iso) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function problemsOf(form, values) {
  const out = {};
  for (const f of form.fields) {
    const p = answerProblem(f, values[f.id]);
    if (p) out[f.id] = p;
  }
  return out;
}

/**
 * A form station (feedback, project submission, ...) for a signed-in
 * attendee: fill it in, see what they sent, and change it while the form
 * allows. Every response is saved against their profile.
 */
export default function StationForm({ station, code, token }) {
  const qc = useQueryClient();
  const form = station.form;
  const [scanId, setScanId] = useState(newScanId);
  const [values, setValues] = useState({});
  const [errors, setErrors] = useState({});
  const [editing, setEditing] = useState(null); // response id being edited
  const [filling, setFilling] = useState(false); // a further response
  const [done, setDone] = useState(null); // { kind: 'sent' | 'updated' }
  const [serverError, setServerError] = useState('');

  const mine = useQuery({
    queryKey: ['station-responses', code, token],
    queryFn: () => myEventApi.stationResponses(token, code),
    retry: false,
  });

  const send = useMutation({
    mutationFn: () =>
      editing ? myEventApi.updateResponse(token, editing, values) : myEventApi.scanStation(token, code, scanId, values),
  });

  if (mine.isLoading) return <p className="mt-6 text-sm text-slate-500">Loading…</p>;
  if (mine.error?.response?.status === 404 || mine.error?.response?.status === 401) {
    return (
      <div className="mt-5 space-y-3 text-sm text-slate-600">
        <p>Your session has expired. Sign in again to fill this form.</p>
        <Link to={`/me?next=${encodeURIComponent(`/station/${code}`)}`} className="ui-btn-primary block py-3 no-underline">Sign in</Link>
      </div>
    );
  }

  const responses = mine.data?.responses ?? [];
  // Judged by the server like a submission: not checked in, wrong status,
  // closed, prerequisites... Shown before they fill anything in.
  const eligibility = mine.data?.eligibility;
  const blocked = eligibility?.result === 'rejected' ? eligibility.reason : null;
  const limit = station.max_per_attendee || 0;
  const limitReached = limit > 0 && responses.length >= limit;
  const showForm = editing || (!blocked && (filling || (!limitReached && responses.length === 0)));

  const set = (id, v) => {
    setValues((p) => ({ ...p, [id]: v }));
    if (errors[id]) setErrors((e) => ({ ...e, [id]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setServerError('');
    const problems = problemsOf(form, values);
    setErrors(problems);
    if (Object.keys(problems).length) {
      document.getElementById(`ff-${Object.keys(problems)[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    try {
      const res = await send.mutateAsync();
      if (!editing && res.result !== 'accepted') {
        setServerError(res.result === 'duplicate' ? 'You have already sent this form.' : res.reason || 'Not recorded');
        return;
      }
      setDone({ kind: editing ? 'updated' : 'sent' });
      setEditing(null);
      setFilling(false);
      setValues({});
      setScanId(newScanId());
      qc.invalidateQueries({ queryKey: ['station-responses', code, token] });
      qc.invalidateQueries({ queryKey: ['my-event'] });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setServerError(apiMessage(err));
    }
  };

  if (showForm) {
    return (
      <form onSubmit={submit} className="mt-5 text-left" noValidate>
        {form.intro && !editing && <p className="mb-4 whitespace-pre-line text-sm text-slate-700">{form.intro}</p>}
        {editing && (
          <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">
            Editing your response. Your earlier answers are kept for the organizers.
          </p>
        )}
        <FormRenderer form={form} values={values} onChange={set} errors={errors} disabled={send.isPending} />
        {serverError && (
          <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" role="alert">{serverError}</p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {(editing || filling) && (
            <button type="button" className="ui-btn-secondary" onClick={() => { setEditing(null); setFilling(false); setErrors({}); setServerError(''); }}>
              Cancel
            </button>
          )}
          <button type="submit" className="ui-btn-primary py-3 text-base" disabled={send.isPending}>
            {send.isPending ? 'Sending…' : editing ? 'Save changes' : 'Submit'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-5 space-y-4 text-left">
      {blocked && !done && (
        <div className="rounded-xl bg-amber-50 p-4 text-center text-amber-950 ring-2 ring-amber-300" role="status">
          <p className="text-base font-semibold">You can’t fill this form yet</p>
          <p className="mt-1 text-sm">{blocked}</p>
        </div>
      )}
      {done && (
        <div className="rounded-xl bg-emerald-50 p-4 text-center text-emerald-950 ring-2 ring-emerald-300" role="status">
          <p className="text-base font-semibold">{done.kind === 'updated' ? 'Your changes are saved' : form.confirmation || 'Thanks! Your response has been recorded.'}</p>
          <p className="mt-1 text-sm">It is saved to your GDG Kolachi profile.</p>
        </div>
      )}
      {!done && responses.length > 0 && (
        <p className="text-center text-sm text-slate-600">
          {limitReached ? 'You have already sent this form.' : `You have sent ${responses.length} response${responses.length === 1 ? '' : 's'}.`}
        </p>
      )}
      {responses.map((r, i) => (
        <div key={r.id} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <div className="mb-3 flex items-start justify-between gap-3">
            <p className="text-xs text-slate-500">
              {responses.length > 1 ? `Response ${responses.length - i} · ` : ''}Sent {when(r.submitted_at)}
              {r.revision > 1 ? ` · edited ${when(r.updated_at)}` : ''}
            </p>
            {form.allow_edit && (
              <button type="button" className="shrink-0 text-sm font-semibold text-gdg-blue hover:underline"
                onClick={() => { setDone(null); setEditing(r.id); setValues(answersToValues(r.answers)); setErrors({}); }}>
                Edit
              </button>
            )}
          </div>
          <AnswerList answers={r.answers} compact />
        </div>
      ))}
      {!limitReached && !blocked && responses.length > 0 && (
        <button type="button" className="ui-btn-secondary w-full" onClick={() => { setDone(null); setFilling(true); setValues({}); }}>
          Send another response
        </button>
      )}
    </div>
  );
}

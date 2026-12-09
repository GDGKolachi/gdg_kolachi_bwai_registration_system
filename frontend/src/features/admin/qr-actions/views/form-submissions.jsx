import { Fragment, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAdminEvents } from '../../event-management/admin-event-repository';
import { useEventForms, useFormResponses } from '../qr-actions-repository';
import { STATE_STYLES } from '../qr-actions-constants';
import AnswerList from '../../../../shared/forms/AnswerList';
import { answerText, fieldTypeLabel } from '../../../../shared/forms/form-schema';

const when = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

/**
 * Columns for a form's responses: today's questions in form order, then any
 * question that was answered under an earlier version and later removed.
 */
function columnsOf(form, responses) {
  const cols = (form?.fields ?? []).filter((f) => f.type !== 'section').map((f) => ({ id: f.id, label: f.label, type: f.type }));
  const known = new Set(cols.map((c) => c.id));
  for (const r of responses) {
    for (const a of r.answers ?? []) {
      if (!known.has(a.id)) {
        known.add(a.id);
        cols.push({ id: a.id, label: `${a.label} (removed)`, type: a.type });
      }
    }
  }
  return cols;
}

const answerOf = (response, id) => (response.answers ?? []).find((a) => a.id === id);

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(name, columns, responses) {
  const header = ['Name', 'Email', 'Team', 'Submitted', 'Last edited', 'Voided', ...columns.map((c) => c.label)];
  const rows = responses.map((r) => [
    r.attendee_name,
    r.attendee_email,
    r.team_number != null ? `Team ${r.team_number}${r.team_name ? ` · ${r.team_name}` : ''}` : '',
    r.submitted_at,
    r.revision > 1 ? r.updated_at : '',
    r.voided ? 'yes' : '',
    ...columns.map((c) => answerText(answerOf(r, c.id))),
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-responses.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** One question across every live response: counts for choices, average for scales, latest text. */
function QuestionSummary({ column, responses }) {
  const values = responses.map((r) => answerOf(r, column.id)?.value).filter((v) => v !== null && v !== undefined && v !== '');
  const answered = values.length;

  let body;
  if (['multiple_choice', 'dropdown', 'checkboxes'].includes(column.type)) {
    const counts = new Map();
    for (const v of values) for (const x of Array.isArray(v) ? v : [v]) counts.set(x, (counts.get(x) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    body = (
      <ul className="space-y-1.5">
        {top.map(([label, n]) => (
          <li key={label} className="text-sm">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate text-slate-700">{label}</span>
              <span className="shrink-0 tabular-nums text-slate-500">{n} · {Math.round((n / Math.max(answered, 1)) * 100)}%</span>
            </div>
            <div className="mt-0.5 h-1.5 rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full bg-gdg-blue" style={{ width: `${(n / Math.max(answered, 1)) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    );
  } else if (['linear_scale', 'rating', 'number'].includes(column.type)) {
    const nums = values.map(Number).filter(Number.isFinite);
    const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    const dist = new Map();
    for (const n of nums) dist.set(n, (dist.get(n) ?? 0) + 1);
    body = (
      <div>
        <p className="text-2xl font-bold tabular-nums text-slate-900">
          {avg == null ? '–' : avg.toFixed(1)}
          <span className="ml-1 text-sm font-normal text-slate-500">average</span>
        </p>
        {column.type !== 'number' && (
          <p className="mt-1 text-xs tabular-nums text-slate-500">
            {[...dist.entries()].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${k}${column.type === 'rating' ? '★' : ''}: ${n}`).join(' · ')}
          </p>
        )}
      </div>
    );
  } else {
    body = (
      <ul className="space-y-1 text-sm text-slate-700">
        {values.slice(0, 5).map((v, i) => (
          <li key={i} className="truncate border-l-2 border-slate-200 pl-2">{Array.isArray(v) ? v.join(', ') : String(v)}</li>
        ))}
        {values.length > 5 && <li className="text-xs text-slate-500">and {values.length - 5} more in Responses</li>}
      </ul>
    );
  }

  return (
    <div className="ui-card p-4">
      <h3 className="text-sm font-semibold text-slate-900">{column.label}</h3>
      <p className="mb-3 text-xs text-slate-500">{fieldTypeLabel(column.type)} · {answered} answer{answered === 1 ? '' : 's'}</p>
      {answered ? body : <p className="text-sm text-slate-400">No answers yet.</p>}
    </div>
  );
}

function Responses({ actionId }) {
  const { data, isLoading } = useFormResponses(actionId);
  const [view, setView] = useState('summary');
  const [search, setSearch] = useState('');
  const [showVoided, setShowVoided] = useState(false);
  const [open, setOpen] = useState(null);

  const all = data?.responses ?? [];
  const live = all.filter((r) => !r.voided);
  const columns = columnsOf(data?.action?.form, all);
  const shown = (showVoided ? all : live).filter((r) =>
    !search.trim() ||
    `${r.attendee_name} ${r.attendee_email} ${r.team_name ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const preview = columns.slice(0, 3);

  if (isLoading || !data) return <p className="py-6 text-sm text-slate-500">Loading responses…</p>;

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist">
          {[['summary', 'Summary'], ['responses', `Responses (${live.length})`]].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={view === key}
              className={`rounded-lg px-3 py-1.5 ${view === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
              onClick={() => setView(key)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="ui-btn-secondary" disabled={!all.length}
          onClick={() => downloadCsv(data.action.name, columns, showVoided ? all : live)}>
          Export CSV
        </button>
      </div>

      {view === 'summary' ? (
        live.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">No responses yet. Share the form QR from QR actions.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {columns.map((c) => <QuestionSummary key={c.id} column={c} responses={live} />)}
          </div>
        )
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input className="ui-input max-w-xs" placeholder="Search name, email or team" value={search}
              onChange={(e) => setSearch(e.target.value)} aria-label="Search responses" />
            {all.length > live.length && (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} />
                Show voided ({all.length - live.length})
              </label>
            )}
          </div>
          {shown.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">No responses match.</p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-xl ring-1 ring-slate-200">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Attendee</th>
                    <th className="px-3 py-2">Submitted</th>
                    {preview.map((c) => <th key={c.id} className="max-w-[14rem] truncate px-3 py-2">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {shown.map((r) => (
                    <Fragment key={r.id}>
                      <tr className={`cursor-pointer hover:bg-slate-50 ${r.voided ? 'text-slate-400' : ''}`}
                        onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                        <td className="px-3 py-2">
                          <Link to={`/admin/attendees/${r.attendee_id}`} onClick={(e) => e.stopPropagation()}
                            className={`font-medium no-underline hover:underline ${r.voided ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                            {r.attendee_name}
                          </Link>
                          <span className="block text-xs text-slate-500">
                            {r.team_number != null ? `Team ${r.team_number}${r.team_name ? ` · ${r.team_name}` : ''}` : r.attendee_email}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">
                          {when(r.submitted_at)}
                          {r.revision > 1 && <span className="block">edited {when(r.updated_at)}</span>}
                          {r.voided && <span className="block font-semibold text-rose-700">Voided</span>}
                        </td>
                        {preview.map((c) => (
                          <td key={c.id} className="max-w-[14rem] truncate px-3 py-2 text-slate-700">{answerText(answerOf(r, c.id))}</td>
                        ))}
                      </tr>
                      {open === r.id && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={2 + preview.length} className="px-4 py-4">
                            <AnswerList answers={r.answers} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Every form of an event and what people answered: a summary per question,
 * each response (linked to the attendee's profile) and a CSV export.
 */
export default function FormSubmissions() {
  const [params, setParams] = useSearchParams();
  const eventId = params.get('event') ?? '';
  const { data: events } = useAdminEvents();
  const { data: forms, isLoading } = useEventForms(eventId);
  const formId = params.get('form') ?? forms?.[0]?.id ?? '';

  const set = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true });

  return (
    <div>
      <header className="mb-6">
        <h1>Submissions</h1>
        <p className="mt-1 text-sm text-slate-600">
          Responses to the forms attendees fill by scanning a form QR: feedback, hackathon and project submissions.
          Each response is also on the attendee&apos;s profile.
        </p>
      </header>

      <div className="max-w-md">
        <label className="ui-label-sentence" htmlFor="sub-event">Event</label>
        <select id="sub-event" className="ui-input" value={eventId} onChange={(e) => set({ event: e.target.value })}>
          <option value="">Choose an event…</option>
          {(events ?? []).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
      </div>

      {!eventId ? null : isLoading ? (
        <p className="mt-6 text-sm text-slate-500">Loading forms…</p>
      ) : !forms?.length ? (
        <div className="ui-card mt-6 p-6 text-sm text-slate-600">
          This event has no forms yet. Create one in <Link to="/admin/qr-actions" className="font-semibold text-gdg-blue">QR actions</Link> with
          the type <strong>Form</strong>.
        </div>
      ) : (
        <>
          <div className="mt-6 flex gap-3 overflow-x-auto pb-1" role="tablist" aria-label="Forms">
            {forms.map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={f.id === formId}
                onClick={() => set({ event: eventId, form: f.id })}
                className={`min-w-[12rem] shrink-0 rounded-xl p-3 text-left ring-1 transition ${
                  f.id === formId ? 'bg-gdg-blue/5 ring-gdg-blue' : 'bg-white ring-slate-200 hover:ring-slate-300'
                }`}>
                <span className="block font-semibold text-slate-900">{f.name}</span>
                <span className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${STATE_STYLES[f.state]}`}>{f.state}</span>
                  {f.responses} response{f.responses === 1 ? '' : 's'}
                </span>
              </button>
            ))}
          </div>
          {formId && <Responses key={formId} actionId={formId} />}
        </>
      )}
    </div>
  );
}

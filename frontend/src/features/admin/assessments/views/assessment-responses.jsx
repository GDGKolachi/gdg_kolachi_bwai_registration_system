import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAssessmentResponses } from '../assessments-api';

function profileUrl(value) {
  if (!value) return null;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** Hiring assessment answers for one event, best score first. */
export default function AssessmentResponses() {
  const { eventId } = useParams();
  const { data, isLoading, error } = useAssessmentResponses(eventId);
  const [minScore, setMinScore] = useState('');
  const [checkedInOnly, setCheckedInOnly] = useState(false);
  const [openId, setOpenId] = useState(null);

  const responses = useMemo(() => {
    const all = data?.responses ?? [];
    return all.filter(
      (r) => (minScore === '' || r.score >= Number(minScore)) && (!checkedInOnly || r.checked_in),
    );
  }, [data, minScore, checkedInOnly]);

  if (isLoading) {
    return <div className="py-24 text-center text-sm font-medium text-slate-500">Loading answers…</div>;
  }
  if (error) {
    return (
      <div className="ui-card border-rose-200/80 bg-rose-50/50 px-5 py-4 text-sm font-medium text-rose-800">
        Could not load the hiring answers for this event.
      </div>
    );
  }

  const questions = data?.questions ?? [];
  const total = data?.responses?.length ?? 0;
  const maxScore = data?.responses?.[0]?.max_score ?? 0;

  return (
    <div>
      <Link to="/admin/events" className="ui-link-back">← Back to events</Link>
      <div className="admin-page-head">
        <h1>Hiring answers</h1>
        <p>
          {data?.event?.title}
          {data?.assessment?.partner_name ? ` · for ${data.assessment.partner_name}` : ''} · {total} submitted.
          Everyone listed agreed to share their answers.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div>
          <label className="ui-label" htmlFor="ar-min-score">Minimum score</label>
          <select id="ar-min-score" value={minScore} onChange={(e) => setMinScore(e.target.value)} className="ui-input !w-40">
            <option value="">Any</option>
            {Array.from({ length: maxScore }, (_, i) => maxScore - i).map((s) => (
              <option key={s} value={s}>{s} or more</option>
            ))}
          </select>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={checkedInOnly} onChange={(e) => setCheckedInOnly(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30" />
          Checked in only
        </label>
        <span className="pb-2.5 text-sm text-slate-600">Showing {responses.length} of {total}</span>
      </div>

      {responses.length === 0 ? (
        <div className="ui-card-quiet px-5 py-10 text-center text-sm text-slate-600">
          {total === 0 ? 'No one has answered the hiring questions yet.' : 'No answers match these filters.'}
        </div>
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Score</th>
                <th>Organization</th>
                <th>Links</th>
                <th>Registration</th>
                <th>Checked in</th>
                <th><span className="sr-only">Answers</span></th>
              </tr>
            </thead>
            <tbody>
              {responses.map((r) => (
                <ResponseRows key={r.id} response={r} questions={questions} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ResponseRows({ response: r, questions, open, onToggle }) {
  const linkedin = profileUrl(r.linkedin);
  const github = profileUrl(r.github);
  return (
    <>
      <tr>
        <td>
          <div className="font-semibold text-slate-900">{r.name}</div>
          <div className="text-xs text-slate-500">{r.email}</div>
        </td>
        <td className="whitespace-nowrap font-semibold tabular-nums">{r.score} / {r.max_score}</td>
        <td>{r.university_org || '—'}</td>
        <td className="whitespace-nowrap">
          {linkedin && <a href={linkedin} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">LinkedIn</a>}
          {linkedin && github && ' · '}
          {github && <a href={github} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">GitHub</a>}
          {!linkedin && !github && '—'}
        </td>
        <td className="capitalize">{r.status}</td>
        <td>{r.checked_in ? 'Yes' : 'No'}</td>
        <td className="text-right">
          <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" aria-expanded={open} onClick={onToggle}>
            {open ? 'Hide answers' : 'Read answers'}
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="!bg-slate-50/80">
            <dl className="grid gap-3 py-1 sm:grid-cols-2">
              {questions.map((q) => (
                <div key={q.id}>
                  <dt className="text-xs font-semibold text-slate-500">{q.label}</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-sm text-slate-900">{r.answers?.[q.id] || '—'}</dd>
                </div>
              ))}
            </dl>
          </td>
        </tr>
      )}
    </>
  );
}

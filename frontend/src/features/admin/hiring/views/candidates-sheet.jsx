import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useHiringCandidates, useHiringEvents, useReviewCandidate, useSetScoring } from '../hiring-api';
import {
  DECISIONS, candidatesCsv, countDecisions, csvFileName, decisionOf, downloadText,
  filterCandidates, profileUrl, sortCandidates,
} from '../sheet-utils';
import CandidatePanel from '../components/candidate-panel';
import ScoringDialog from '../components/scoring-dialog';

// Column widths in px. The table is laid out fixed so long answers cut off
// with an ellipsis instead of stretching their column.
const COL = { index: 44, name: 220, decision: 140, score: 92, checkedIn: 96, profiles: 150, choice: 220, text: 300 };

const errorText = (err, fallback) => {
  const m = err?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || fallback;
};

/**
 * The candidates sheet: one row per person who agreed to share their hiring
 * answers, one column per question. It is the whole panel for a hiring
 * partner account, and shows no contact details.
 */
export default function CandidatesSheet() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const { data: events, isLoading: eventsLoading, error: eventsError } = useHiringEvents();
  const { data: sheet, isLoading, error } = useHiringCandidates(eventId);
  const review = useReviewCandidate(eventId);
  const setScoring = useSetScoring(eventId);

  const [query, setQuery] = useState('');
  const [minScore, setMinScore] = useState(0);
  const [decision, setDecision] = useState('all');
  const [checkedInOnly, setCheckedInOnly] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [sort, setSort] = useState('score');
  const [openId, setOpenId] = useState(null);
  const [scoringOpen, setScoringOpen] = useState(false);

  // No event in the URL yet: open the first one this account may see.
  useEffect(() => {
    if (!eventId && events?.length) navigate(`/admin/hiring/${events[0].id}`, { replace: true });
  }, [eventId, events, navigate]);

  // A minimum score chosen for another event, or before a rescore, may be
  // higher than anyone can now reach; treat it as "any".
  const maxScore = sheet?.max_score ?? 0;
  const minShown = minScore > maxScore ? 0 : minScore;

  const all = useMemo(() => sheet?.candidates ?? [], [sheet]);
  const rows = useMemo(
    () => sortCandidates(filterCandidates(all, { query, minScore: minShown, decision, checkedInOnly }), sort),
    [all, query, minShown, decision, checkedInOnly, sort],
  );
  const counts = useMemo(() => countDecisions(all), [all]);
  const open = all.find((c) => c.id === openId) ?? null;

  if (eventsLoading || (eventId && isLoading)) {
    return <div className="py-24 text-center text-sm font-medium text-slate-500">Loading candidates…</div>;
  }
  if (eventsError || error) {
    return (
      <div className="ui-card border-rose-200/80 bg-rose-50/50 px-5 py-4 text-sm font-medium text-rose-800">
        {errorText(error || eventsError, 'Could not load the candidates.')}
      </div>
    );
  }
  if (!events?.length) {
    return (
      <div className="ui-card mx-auto mt-10 max-w-md p-6 text-center sm:p-8">
        <h1 className="text-lg font-bold tracking-tight text-slate-900">No candidates to show yet</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          No event with hiring questions has been shared with your account. Ask the organizers to add one.
        </p>
      </div>
    );
  }
  if (!sheet) return null;

  const questions = sheet.scoring.questions;
  const tableWidth = COL.index + COL.name + COL.decision + COL.score + COL.checkedIn + COL.profiles
    + questions.reduce((sum, q) => sum + (q.type === 'text' ? COL.text : COL.choice), 0);

  const saveReview = (candidateId, changes) =>
    review.mutate({ candidateId, review: changes }, {
      onError: (err) => toast.error(errorText(err, 'Could not save. Your change was undone.')),
    });

  const saveScoring = (points) =>
    setScoring.mutate(points, {
      onSuccess: (saved) => {
        setScoringOpen(false);
        toast.success(saved.custom ? 'Rescored with your points' : 'Back to the event’s scoring');
      },
      onError: (err) => toast.error(errorText(err, 'Could not save the scoring')),
    });

  const download = () => downloadText(csvFileName(sheet.event.title), candidatesCsv(sheet, rows));

  const headCell = 'border-b border-r border-slate-200 bg-slate-100 px-3 py-2.5 text-left align-bottom text-xs font-semibold leading-snug text-slate-700';
  const cell = `border-b border-r border-slate-100 px-3 align-middle ${wrap ? 'py-2.5' : 'py-2'}`;
  const clip = wrap ? 'whitespace-normal break-words' : 'truncate';

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="admin-page-head !mb-0">
          <h1>Candidates</h1>
          <p>
            {sheet.event.title}. Everyone listed agreed to share their answers with{' '}
            {sheet.partner_name || 'the event’s hiring partner'}.
          </p>
          <p className="!mt-1 font-semibold !text-slate-900">
            {all.length} {all.length === 1 ? 'candidate' : 'candidates'} · {counts.shortlist} shortlisted · {counts.maybe} maybe · {counts.none} still to review
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {sheet.scoring.custom && (
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">Using your own scoring</span>
          )}
          <button type="button" className="ui-btn-secondary" onClick={() => setScoringOpen(true)}>How scoring works</button>
          <button type="button" className="ui-btn-primary" onClick={download} disabled={rows.length === 0}
            title="A CSV file of the rows shown, which Excel opens directly">
            Download for Excel
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        {events.length > 1 && (
          <div>
            <label className="ui-label" htmlFor="hp-event">Event</label>
            <select id="hp-event" className="ui-input !w-64" value={eventId}
              onChange={(e) => { setOpenId(null); navigate(`/admin/hiring/${e.target.value}`); }}>
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
          </div>
        )}
        <div className="min-w-[14rem] max-w-xs flex-1">
          <label className="ui-label" htmlFor="hp-q">Search</label>
          <input id="hp-q" type="search" className="ui-input" placeholder="Name, organization or answer"
            value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div>
          <label className="ui-label" htmlFor="hp-min">Minimum score</label>
          <select id="hp-min" className="ui-input !w-36" value={minShown} onChange={(e) => setMinScore(Number(e.target.value))}>
            <option value={0}>Any</option>
            {Array.from({ length: Math.min(maxScore, 50) }, (_, i) => maxScore - i).map((s) => (
              <option key={s} value={s}>{s === maxScore ? `${s} only` : `${s} or more`}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="ui-label" htmlFor="hp-dec">My decision</label>
          <select id="hp-dec" className="ui-input !w-36" value={decision} onChange={(e) => setDecision(e.target.value)}>
            <option value="all">All</option>
            {DECISIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" className="h-4 w-4" checked={checkedInOnly} onChange={(e) => setCheckedInOnly(e.target.checked)} />
          At the event now
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" className="h-4 w-4" checked={wrap} onChange={(e) => setWrap(e.target.checked)} />
          Wrap long answers
        </label>
        <span className="ml-auto flex min-h-11 items-center text-sm text-slate-600" aria-live="polite">
          Showing {rows.length} of {all.length}
        </span>
      </div>

      <div className="flex flex-col items-start gap-5 xl:flex-row">
        <div className="ui-table-wrap w-full min-w-0 flex-1">
          <table className="table-fixed border-separate border-spacing-0 text-[13px] text-slate-900" style={{ width: tableWidth }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: COL.index }} className={`${headCell} sticky left-0 z-20 text-right`}>#</th>
                <th scope="col" style={{ width: COL.name, left: COL.index }} className={`${headCell} sticky z-20 !border-r-2 !border-r-slate-300`}
                  aria-sort={sort === 'name' ? 'ascending' : 'none'}>
                  <button type="button" className="font-semibold hover:text-gdg-blue" onClick={() => setSort('name')}>
                    Candidate{sort === 'name' && <span aria-hidden> ↑</span>}
                  </button>
                </th>
                <th scope="col" style={{ width: COL.decision }} className={headCell}>My decision</th>
                <th scope="col" style={{ width: COL.score }} className={headCell} aria-sort={sort === 'score' ? 'descending' : 'none'}>
                  <button type="button" className="font-semibold hover:text-gdg-blue" onClick={() => setSort('score')}>
                    Score{sort === 'score' && <span aria-hidden> ↓</span>}
                  </button>
                </th>
                <th scope="col" style={{ width: COL.checkedIn }} className={headCell}>At event</th>
                <th scope="col" style={{ width: COL.profiles }} className={headCell}>Profiles</th>
                {questions.map((q, i) => (
                  <th key={q.id} scope="col" title={q.label} style={{ width: q.type === 'text' ? COL.text : COL.choice }} className={headCell}>
                    <span className="line-clamp-2"><span className="text-blue-700">Q{i + 1}</span> {q.label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => {
                const selected = c.id === openId;
                const rowBg = selected ? 'bg-blue-50' : 'bg-white';
                const d = decisionOf(c.decision);
                const linkedin = profileUrl(c.linkedin);
                const github = profileUrl(c.github);
                return (
                  <tr key={c.id} className={rowBg}>
                    <td className={`${cell} ${rowBg} sticky left-0 z-10 text-right tabular-nums text-slate-600`}>{i + 1}</td>
                    <th scope="row" style={{ left: COL.index }} className={`${cell} ${rowBg} sticky z-10 !border-r-2 !border-r-slate-300 text-left font-normal`}>
                      <button type="button" aria-pressed={selected} onClick={() => setOpenId(selected ? null : c.id)}
                        className="block w-full text-left hover:text-gdg-blue">
                        <span className="block truncate font-bold">{c.name}</span>
                        <span className="block truncate text-xs text-slate-600">{c.organization || '—'}</span>
                      </button>
                    </th>
                    <td className={cell}>
                      <select aria-label={`Decision for ${c.name}`} value={d.value}
                        onChange={(e) => saveReview(c.id, { decision: e.target.value })}
                        className={`h-9 w-full rounded-lg px-2 text-[13px] font-semibold ring-1 ${d.className}`}>
                        {DECISIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                      </select>
                    </td>
                    <td className={`${cell} whitespace-nowrap font-bold tabular-nums`}>{c.score} / {c.max_score}</td>
                    <td className={`${cell} ${c.checked_in ? 'font-bold text-emerald-800' : 'text-slate-600'}`}>{c.checked_in ? 'Yes' : 'No'}</td>
                    <td className={`${cell} whitespace-nowrap`}>
                      {linkedin && <a href={linkedin} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">LinkedIn</a>}
                      {linkedin && github && ' · '}
                      {github && <a href={github} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">GitHub</a>}
                      {!linkedin && !github && '—'}
                    </td>
                    {questions.map((q) => {
                      const a = c.answers.find((x) => x.question_id === q.id);
                      const scoredQuestion = q.options.length > 0;
                      return (
                        <td key={q.id} className={cell}>
                          <div className="flex items-start gap-1.5">
                            {a?.points > 0 && (
                              <span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">+{a.points}</span>
                            )}
                            <span title={wrap ? undefined : a?.text}
                              className={`min-w-0 ${clip} ${scoredQuestion && !(a?.points > 0) ? 'text-slate-600' : ''} ${a?.points > 0 ? 'font-semibold' : ''}`}>
                              {a?.text || '—'}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="px-5 py-10 text-center text-sm text-slate-600">
              {all.length === 0 ? 'No one has answered the hiring questions yet.' : 'No candidates match these filters.'}
            </p>
          )}
        </div>

        {open && (
          <CandidatePanel
            key={open.id}
            candidate={open}
            questions={questions}
            onDecision={(value) => saveReview(open.id, { decision: value })}
            onNote={(note) => saveReview(open.id, { note })}
            onClose={() => setOpenId(null)}
          />
        )}
      </div>

      {scoringOpen && (
        <ScoringDialog scoring={sheet.scoring} saving={setScoring.isPending} onSave={saveScoring} onClose={() => setScoringOpen(false)} />
      )}
    </div>
  );
}

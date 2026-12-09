import { useState } from 'react';
import { DECISIONS, profileUrl } from '../sheet-utils';

/**
 * One candidate in full: every question with the whole answer and the points
 * it earned, the reviewer's decision, and their private note.
 *
 * Mount it with `key={candidate.id}` so the note draft starts fresh for each
 * candidate.
 */
export default function CandidatePanel({ candidate, questions, onDecision, onNote, onClose }) {
  const [note, setNote] = useState(candidate.note);

  const saveNote = () => { if (note.trim() !== candidate.note) onNote(note); };
  const linkedin = profileUrl(candidate.linkedin);
  const github = profileUrl(candidate.github);

  return (
    <aside aria-label={`Details for ${candidate.name}`} className="ui-card flex w-full flex-col gap-4 p-5 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:w-96 xl:shrink-0 xl:overflow-y-auto">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">{candidate.name}</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {candidate.organization || 'No organization given'} · Score {candidate.score} / {candidate.max_score} ·{' '}
            {candidate.checked_in ? 'At the event now' : 'Not checked in yet'}
          </p>
          {(linkedin || github) && (
            <p className="mt-1 text-sm">
              {linkedin && <a href={linkedin} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">LinkedIn</a>}
              {linkedin && github && ' · '}
              {github && <a href={github} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">GitHub</a>}
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close details"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-gdg-blue hover:text-gdg-blue">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div className="flex gap-2" role="group" aria-label="My decision">
        {DECISIONS.filter((d) => d.value !== 'none').map((d) => {
          const on = candidate.decision === d.value;
          return (
            <button key={d.value} type="button" aria-pressed={on}
              onClick={() => onDecision(on ? 'none' : d.value)}
              className={`min-h-11 flex-1 rounded-xl text-sm font-bold ring-1 ${on ? d.className : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'}`}>
              {d.label}
            </button>
          );
        })}
      </div>

      <div>
        <label className="ui-label" htmlFor="hp-note">My note (only you see this)</label>
        <textarea id="hp-note" rows={3} maxLength={2000} className="ui-input resize-y" value={note}
          onChange={(e) => setNote(e.target.value)} onBlur={saveNote}
          placeholder="What stood out, what to ask in person" />
      </div>

      <dl className="space-y-3.5 border-t border-slate-200 pt-4">
        {questions.map((q, i) => {
          const answer = candidate.answers.find((a) => a.question_id === q.id);
          return (
            <div key={q.id}>
              <dt className="text-xs font-semibold leading-snug text-slate-600">
                <span className="text-blue-700">Q{i + 1}</span> {q.label}
              </dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-900">
                {answer?.points > 0 && (
                  <span className="mr-1.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">+{answer.points}</span>
                )}
                {answer?.text || '—'}
              </dd>
            </div>
          );
        })}
      </dl>
    </aside>
  );
}

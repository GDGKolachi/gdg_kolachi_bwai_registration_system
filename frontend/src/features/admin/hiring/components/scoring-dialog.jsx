import { useMemo, useState } from 'react';

const MAX_POINTS = 100;

/**
 * How a score is worked out, and the reviewer's own version of it. Each
 * choice question lists its options with the points they earn; changing a
 * number rescores the sheet for this reviewer only. The event's own points
 * are shown beside any number that differs.
 */
export default function ScoringDialog({ scoring, saving, onSave, onClose }) {
  const scored = useMemo(() => scoring.questions.filter((q) => q.options.length > 0), [scoring]);
  // Kept as typed text so a field can be emptied while editing it.
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(scored.map((q) => [q.id, Object.fromEntries(q.options.map((o) => [o.label, String(o.points)]))])));

  const valueOf = (q, o) => draft[q.id][o.label];
  const valid = (text) => /^\d{1,3}$/.test(text) && Number(text) <= MAX_POINTS;
  const allValid = scored.every((q) => q.options.every((o) => valid(valueOf(q, o))));
  const differs = scored.some((q) => q.options.some((o) => Number(valueOf(q, o)) !== o.event_points));
  const max = allValid
    ? scored.reduce((sum, q) => sum + Math.max(...q.options.map((o) => Number(valueOf(q, o)))), 0)
    : null;

  const set = (q, o, text) => setDraft((d) => ({ ...d, [q.id]: { ...d[q.id], [o.label]: text } }));
  const useEventPoints = () =>
    setDraft(Object.fromEntries(scored.map((q) => [q.id, Object.fromEntries(q.options.map((o) => [o.label, String(o.event_points)]))])));

  const submit = (e) => {
    e.preventDefault();
    if (!allValid) return;
    onSave(differs
      ? Object.fromEntries(scored.map((q) => [q.id, Object.fromEntries(q.options.map((o) => [o.label, Number(valueOf(q, o))]))]))
      : null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose} role="presentation">
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="hp-scoring-title"
        className="ui-card flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-b-none rounded-t-2xl shadow-2xl sm:rounded-2xl">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 id="hp-scoring-title" className="text-xl font-bold tracking-tight text-slate-900">How the score is worked out</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Each multiple-choice question gives the points of the option the candidate picked. The score is the total.
            Written answers are for reading and are not scored.
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Change the points to match what you are looking for. It rescores this sheet for your account only.
          </p>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
          {scoring.questions.map((q, i) => (
            <fieldset key={q.id} className="rounded-xl bg-slate-50/70 p-3.5 ring-1 ring-slate-200">
              <legend className="px-1 text-sm font-semibold text-slate-900">
                <span className="text-blue-700">Q{i + 1}</span> {q.label}
              </legend>
              {q.options.length === 0 ? (
                <p className="text-sm text-slate-600">Written answer. Not scored.</p>
              ) : (
                <ul className="space-y-2">
                  {q.options.map((o, j) => {
                    const text = valueOf(q, o);
                    const id = `hp-pts-${i}-${j}`;
                    const changed = valid(text) && Number(text) !== o.event_points;
                    return (
                      <li key={o.label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <label htmlFor={id} className="min-w-0 flex-1 basis-56 text-sm text-slate-800">{o.label}</label>
                        <span className="flex items-center gap-2">
                          {changed && <span className="text-xs text-slate-600">Event: {o.event_points}</span>}
                          <input id={id} type="number" inputMode="numeric" min={0} max={MAX_POINTS} step={1}
                            value={text} onChange={(e) => set(q, o, e.target.value)}
                            aria-invalid={!valid(text)}
                            className={`ui-input !w-20 text-right tabular-nums ${valid(text) ? '' : '!border-gdg-red'} ${changed ? '!border-amber-400 !bg-amber-50' : ''}`} />
                          <span className="text-xs text-slate-600">points</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:px-6">
          <div className="text-sm text-slate-700">
            {allValid
              ? <>Highest possible score: <strong className="tabular-nums">{max}</strong></>
              : <span className="font-medium text-gdg-red">Use whole numbers from 0 to {MAX_POINTS}.</span>}
          </div>
          <div className="flex flex-wrap gap-3">
            {differs && (
              <button type="button" className="ui-btn-secondary" onClick={useEventPoints}>Use the event&rsquo;s scoring</button>
            )}
            <button type="button" className="ui-btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="ui-btn-primary" disabled={!allValid || saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </form>
    </div>
  );
}

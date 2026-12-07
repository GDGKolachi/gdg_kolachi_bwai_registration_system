import { CROSS_BORDER_PAYMENT_QUESTIONS } from '../views/assessment-defaults';

/**
 * Edits an event's extra registration questions inside the event form. Each
 * is a single-choice question every registrant must answer. While editing,
 * a question also carries `optionsText` (one option per line).
 */
export default function ExtraQuestionsEditor({ value, onChange, error }) {
  const questions = value || [];
  const setQuestion = (index, patch) =>
    onChange(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  const move = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  const toOptions = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

  return (
    <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/30 p-4">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Extra questions</div>
      <div className="text-xs text-slate-500">
        Multiple choice questions shown to everyone, right after the motivation question. All are required.
      </div>
      {error && <div className="mt-2 text-xs font-medium text-gdg-red">{error}</div>}

      {questions.map((q, index) => (
        <div key={q.id} className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">Question {index + 1}</span>
            <span className="flex gap-1.5">
              <button type="button" className="ui-btn-secondary !px-2.5 !py-1 text-xs" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move extra question ${index + 1} up`}>Up</button>
              <button type="button" className="ui-btn-secondary !px-2.5 !py-1 text-xs" onClick={() => move(index, 1)} disabled={index === questions.length - 1} aria-label={`Move extra question ${index + 1} down`}>Down</button>
              <button type="button" className="ui-btn-danger !px-2.5 !py-1 text-xs" onClick={() => onChange(questions.filter((_, i) => i !== index))} aria-label={`Remove extra question ${index + 1}`}>Remove</button>
            </span>
          </div>
          <label className="sr-only" htmlFor={`w-xq-label-${q.id}`}>Extra question {index + 1} text</label>
          <input id={`w-xq-label-${q.id}`} type="text" value={q.label} onChange={(e) => setQuestion(index, { label: e.target.value })} placeholder="Question text" className="ui-input" />
          <label className="mt-2 block text-xs font-medium text-slate-600" htmlFor={`w-xq-options-${q.id}`}>Options, one per line</label>
          <textarea
            id={`w-xq-options-${q.id}`}
            rows={4}
            value={q.optionsText ?? (q.options || []).join('\n')}
            onChange={(e) => setQuestion(index, { optionsText: e.target.value, options: toOptions(e.target.value) })}
            className="ui-input mt-1 text-sm"
          />
        </div>
      ))}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => onChange([...questions, { id: `x${Date.now().toString(36)}`, label: '', options: [], optionsText: '' }])}>
          + Add question
        </button>
        <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => onChange(CROSS_BORDER_PAYMENT_QUESTIONS.map((q) => ({ ...q, optionsText: q.options.join('\n') })))}>
          Load cross-border payment questions
        </button>
      </div>
    </div>
  );
}

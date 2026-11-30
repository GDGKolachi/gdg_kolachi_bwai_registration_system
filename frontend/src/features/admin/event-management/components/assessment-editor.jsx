import {
  PRODUCT_ENGINEERING_QUESTIONS,
  optionsToText,
  textToOptions,
} from '../views/assessment-defaults';

const inputCls = 'ui-input';

/**
 * Edits an event's hiring assessment inside the event form. `value` is the
 * stored shape (see backend assessments/assessment.util), except that each
 * choice question also carries `optionsText` while it is being edited.
 */
export default function AssessmentEditor({ value, onChange, error }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const questions = value.questions || [];

  const setQuestion = (index, patch) =>
    set({ questions: questions.map((q, i) => (i === index ? { ...q, ...patch } : q)) });

  const addQuestion = (type) =>
    set({
      questions: [
        ...questions,
        { id: `q${Date.now().toString(36)}`, type, label: '', options: [], optionsText: '' },
      ],
    });

  const move = (index, delta) => {
    const next = [...questions];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    set({ questions: next });
  };

  const loadDefaults = () =>
    set({
      questions: PRODUCT_ENGINEERING_QUESTIONS.map((q) => ({
        ...q,
        optionsText: q.type === 'choice' ? optionsToText(q.options) : '',
      })),
    });

  return (
    <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/30 p-4">
      <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Hiring assessment</div>
      <label className="flex cursor-pointer items-start gap-2">
        <input
          id="w-assessment-enabled"
          type="checkbox"
          checked={!!value.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30"
        />
        <span className="text-sm text-slate-700">Show an optional hiring block on the registration form</span>
      </label>
      <div className="mt-1 ml-6 text-xs text-slate-500">
        Attendees who tick it answer the questions below as part of registering. Answers are listed under Hiring on the event row.
      </div>
      {error && <div className="mt-2 text-xs font-medium text-gdg-red">{error}</div>}

      {value.enabled && (
        <>
          <div className="mt-4">
            <label className="ui-label-sentence" htmlFor="w-assessment-title">Checkbox title</label>
            <input id="w-assessment-title" type="text" value={value.title || ''} onChange={(e) => set({ title: e.target.value })} placeholder="I'm open to product engineering roles" className={inputCls} />
          </div>
          <div className="mt-4">
            <label className="ui-label-sentence" htmlFor="w-assessment-intro">Short explanation</label>
            <textarea id="w-assessment-intro" rows={2} value={value.intro || ''} onChange={(e) => set({ intro: e.target.value })} placeholder="Leave empty for the default text" className={inputCls} />
          </div>
          <div className="mt-4">
            <label className="ui-label-sentence" htmlFor="w-assessment-partner">Hiring partner name</label>
            <input id="w-assessment-partner" type="text" value={value.partner_name || ''} onChange={(e) => set({ partner_name: e.target.value })} className={inputCls} />
            <div className="mt-1 text-xs text-slate-500">Used in the consent line. Leave empty to say &quot;the event&apos;s hiring partner&quot;.</div>
          </div>
          <div className="mt-4">
            <label className="ui-label-sentence" htmlFor="w-assessment-consent">Consent line</label>
            <input id="w-assessment-consent" type="text" value={value.consent_text || ''} onChange={(e) => set({ consent_text: e.target.value })} placeholder="Leave empty for the default line" className={inputCls} />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800">Questions ({questions.length})</span>
            <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={loadDefaults}>
              Load product engineering questions
            </button>
          </div>

          {questions.map((q, index) => (
            <div key={q.id} className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  {index + 1}. {q.type === 'choice' ? 'Multiple choice' : 'Written answer'}
                </span>
                <span className="flex gap-1.5">
                  <button type="button" className="ui-btn-secondary !px-2.5 !py-1 text-xs" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move question ${index + 1} up`}>Up</button>
                  <button type="button" className="ui-btn-secondary !px-2.5 !py-1 text-xs" onClick={() => move(index, 1)} disabled={index === questions.length - 1} aria-label={`Move question ${index + 1} down`}>Down</button>
                  <button type="button" className="ui-btn-danger !px-2.5 !py-1 text-xs" onClick={() => set({ questions: questions.filter((_, i) => i !== index) })} aria-label={`Remove question ${index + 1}`}>Remove</button>
                </span>
              </div>
              <label className="sr-only" htmlFor={`w-aq-label-${q.id}`}>Question {index + 1} text</label>
              <input id={`w-aq-label-${q.id}`} type="text" value={q.label} onChange={(e) => setQuestion(index, { label: e.target.value })} placeholder="Question text" className={inputCls} />
              {q.type === 'choice' && (
                <>
                  <label className="mt-2 block text-xs font-medium text-slate-600" htmlFor={`w-aq-options-${q.id}`}>
                    Options, one per line as: answer | points
                  </label>
                  <textarea
                    id={`w-aq-options-${q.id}`}
                    rows={4}
                    value={q.optionsText ?? optionsToText(q.options)}
                    onChange={(e) => setQuestion(index, { optionsText: e.target.value, options: textToOptions(e.target.value) })}
                    placeholder={'I proposed it. | 1\nSomeone handed me a spec. | 0'}
                    className={`${inputCls} mt-1 font-mono text-xs`}
                  />
                </>
              )}
            </div>
          ))}

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => addQuestion('choice')}>+ Multiple choice</button>
            <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => addQuestion('text')}>+ Written answer</button>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Points are only used to sort answers for reviewers. Attendees never see them.
          </div>
        </>
      )}
    </div>
  );
}

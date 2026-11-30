const MAX_TEXT = 600;

/**
 * Opt-in hiring assessment on the registration form. The questions come from
 * the event (`event.assessment`), so nothing here is specific to one event.
 * Unticked, the form behaves exactly as it does without an assessment.
 */
export default function AssessmentFields({ assessment, value, onChange, errors }) {
  if (!assessment?.questions?.length) return null;
  const { optIn, answers, consent } = value;
  const total = assessment.questions.length;

  const setAnswer = (id, answer) => onChange({ ...value, answers: { ...answers, [id]: answer } });

  return (
    <section className="assessment-card mb-6 overflow-hidden rounded-2xl border-2 border-gdg-blue">
      <label className="assessment-toggle flex cursor-pointer items-start gap-3 bg-blue-50 p-4" htmlFor="assessment-opt-in">
        <input
          id="assessment-opt-in"
          type="checkbox"
          checked={optIn}
          onChange={(e) => onChange({ ...value, optIn: e.target.checked })}
          className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30"
        />
        <span className="flex flex-col gap-1">
          <span className="assessment-kicker text-[0.7rem] font-bold uppercase tracking-widest text-blue-800">
            Hiring track · optional
          </span>
          <span className="text-base font-bold leading-snug text-slate-900">{assessment.title}</span>
          <span className="text-sm leading-relaxed text-slate-700">{assessment.intro}</span>
        </span>
      </label>

      {optIn && (
        <div className="border-t border-blue-200 p-4 sm:p-5">
          {assessment.questions.map((q, index) => {
            const error = errors?.[`assessment.${q.id}`];
            const prefix = `${index + 1} of ${total} · `;
            if (q.type === 'choice') {
              return (
                <fieldset key={q.id} className="mb-6">
                  <legend className="ui-label-sentence mb-2.5">
                    <span className="font-bold text-slate-500">{prefix}</span>
                    {q.label}
                  </legend>
                  <div className="space-y-2">
                    {q.options.map((option) => {
                      const checked = answers[q.id] === option;
                      return (
                        <label
                          key={option}
                          className={`assessment-option flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition ${
                            checked
                              ? 'is-checked border-gdg-blue bg-gdg-blue/5 font-semibold text-slate-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-gdg-blue/50'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`assessment-${q.id}`}
                            value={option}
                            checked={checked}
                            onChange={() => setAnswer(q.id, option)}
                            className="h-4 w-4 shrink-0 border-slate-300 text-gdg-blue focus:ring-gdg-blue/30"
                          />
                          {option}
                        </label>
                      );
                    })}
                  </div>
                  {error && <div className="mt-1.5 text-xs font-medium text-gdg-red">{error}</div>}
                </fieldset>
              );
            }
            const text = answers[q.id] || '';
            return (
              <div key={q.id} className="mb-6">
                <label className="ui-label-sentence" htmlFor={`assessment-${q.id}`}>
                  <span className="font-bold text-slate-500">{prefix}</span>
                  {q.label}
                </label>
                <textarea
                  id={`assessment-${q.id}`}
                  value={text}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  rows={4}
                  maxLength={MAX_TEXT + 100}
                  className={`ui-input min-h-28 resize-y ${error ? 'border-rose-300 focus:border-gdg-red focus:ring-gdg-red/15' : ''}`}
                />
                <div className="mt-1.5 flex items-center justify-between">
                  {error ? <div className="text-xs font-medium text-gdg-red">{error}</div> : <span />}
                  <span className={`text-xs tabular-nums ${text.length > MAX_TEXT ? 'font-medium text-gdg-red' : 'text-slate-500'}`}>
                    {text.length} / {MAX_TEXT}
                  </span>
                </div>
              </div>
            );
          })}

          <label className="assessment-consent flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-700" htmlFor="assessment-consent">
            <input
              id="assessment-consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => onChange({ ...value, consent: e.target.checked })}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-gdg-blue focus:ring-gdg-blue/30"
            />
            {assessment.consentText}
          </label>
          {errors?.['assessment.consent'] && (
            <div className="mt-1.5 text-xs font-medium text-gdg-red">{errors['assessment.consent']}</div>
          )}
        </div>
      )}
    </section>
  );
}

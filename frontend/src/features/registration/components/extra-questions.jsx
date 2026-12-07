/**
 * Extra single-choice questions an event adds to its registration form
 * (`event.extraQuestions`). Everyone answers them; each is a radio group.
 */
export default function ExtraQuestions({ questions, value, onChange, errors }) {
  if (!questions?.length) return null;
  return (
    <>
      {questions.map((q) => {
        const error = errors?.[`extra.${q.id}`];
        return (
          <fieldset key={q.id} className="mb-5">
            <legend className="ui-label-sentence mb-2">{q.label} *</legend>
            <div className="space-y-2">
              {q.options.map((option) => {
                const checked = value?.[q.id] === option;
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
                      name={`extra-${q.id}`}
                      value={option}
                      checked={checked}
                      onChange={() => onChange({ ...value, [q.id]: option })}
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
      })}
    </>
  );
}

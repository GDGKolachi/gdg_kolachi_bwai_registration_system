import { useState } from 'react';
import { LIMITS } from './form-schema';

function Choice({ field, value, onChange, idBase }) {
  const options = field.options ?? [];
  const isOther = value !== undefined && value !== null && value !== '' && !options.includes(value);
  const [otherOn, setOtherOn] = useState(isOther);
  const [otherText, setOtherText] = useState(isOther ? value : '');

  if (field.type === 'dropdown') {
    return (
      <select id={idBase} className="ui-input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }

  return (
    <div className="space-y-2" role="radiogroup" aria-labelledby={`${idBase}-label`}>
      {options.map((o) => (
        <label key={o} className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-800">
          <input type="radio" className="mt-0.5" name={idBase} checked={!otherOn && value === o}
            onChange={() => { setOtherOn(false); onChange(o); }} />
          <span>{o}</span>
        </label>
      ))}
      {field.allow_other && (
        <div className="flex items-center gap-2.5 text-sm text-slate-800">
          <input type="radio" name={idBase} aria-label="Other" checked={otherOn}
            onChange={() => { setOtherOn(true); onChange(otherText || null); }} />
          <span>Other:</span>
          <input className="ui-input py-1.5" maxLength={LIMITS.option} value={otherText} aria-label="Other answer"
            onFocus={() => { if (!otherOn) { setOtherOn(true); onChange(otherText || null); } }}
            onChange={(e) => { setOtherText(e.target.value); onChange(e.target.value || null); }} />
        </div>
      )}
    </div>
  );
}

function Checkboxes({ field, value, onChange }) {
  const options = field.options ?? [];
  const picked = Array.isArray(value) ? value : [];
  const existingOther = picked.find((v) => !options.includes(v)) ?? '';
  const [otherOn, setOtherOn] = useState(!!existingOther);
  const [otherText, setOtherText] = useState(existingOther);

  const emit = (chosen, on = otherOn, text = otherText) => {
    const list = options.filter((o) => chosen.includes(o));
    if (on && text.trim()) list.push(text);
    onChange(list);
  };
  const chosen = picked.filter((v) => options.includes(v));

  return (
    <div className="space-y-2">
      {options.map((o) => (
        <label key={o} className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-800">
          <input type="checkbox" className="mt-0.5" checked={chosen.includes(o)}
            onChange={() => emit(chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o])} />
          <span>{o}</span>
        </label>
      ))}
      {field.allow_other && (
        <div className="flex items-center gap-2.5 text-sm text-slate-800">
          <input type="checkbox" aria-label="Other" checked={otherOn}
            onChange={(e) => { setOtherOn(e.target.checked); emit(chosen, e.target.checked); }} />
          <span>Other:</span>
          <input className="ui-input py-1.5" maxLength={LIMITS.option} value={otherText} aria-label="Other answer"
            onChange={(e) => { setOtherText(e.target.value); setOtherOn(true); emit(chosen, true, e.target.value); }} />
        </div>
      )}
      {(field.min != null || field.max != null) && (
        <p className="text-xs text-slate-500">
          {field.min != null && field.max != null
            ? `Pick ${field.min === field.max ? field.min : `${field.min} to ${field.max}`}`
            : field.min != null ? `Pick at least ${field.min}` : `Pick up to ${field.max}`}
        </p>
      )}
    </div>
  );
}

function Scale({ field, value, onChange, idBase }) {
  const from = field.min ?? 1;
  const to = field.max ?? 5;
  const steps = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby={`${idBase}-label`}>
        {steps.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n}
            className={`h-10 min-w-10 rounded-lg px-2 text-sm font-semibold ring-1 transition ${
              value === n ? 'bg-gdg-blue text-white ring-gdg-blue' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
            }`}
            onClick={() => onChange(value === n ? null : n)}>
            {n}
          </button>
        ))}
      </div>
      {(field.min_label || field.max_label) && (
        <div className="mt-1.5 flex justify-between gap-4 text-xs text-slate-500">
          <span>{field.min_label ? `${from}: ${field.min_label}` : ''}</span>
          <span className="text-right">{field.max_label ? `${to}: ${field.max_label}` : ''}</span>
        </div>
      )}
    </div>
  );
}

function Rating({ field, value, onChange, idBase }) {
  const max = field.max ?? 5;
  return (
    <div className="flex gap-1" role="radiogroup" aria-labelledby={`${idBase}-label`}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of ${max}`}
          className={`text-3xl leading-none transition ${value >= n ? 'text-amber-400' : 'text-slate-300 hover:text-amber-200'}`}
          onClick={() => onChange(value === n ? null : n)}>
          ★
        </button>
      ))}
    </div>
  );
}

const INPUT_TYPES = { email: 'email', url: 'url', phone: 'tel', number: 'number', date: 'date', time: 'time' };

function Input({ field, value, onChange, idBase }) {
  if (field.type === 'paragraph') {
    return (
      <textarea id={idBase} className="ui-input min-h-28" maxLength={LIMITS.paragraph} value={value ?? ''}
        onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <input id={idBase} className="ui-input" type={INPUT_TYPES[field.type] ?? 'text'}
      maxLength={field.type === 'short_text' ? LIMITS.shortText : undefined}
      min={field.type === 'number' ? field.min ?? undefined : undefined}
      max={field.type === 'number' ? field.max ?? undefined : undefined}
      inputMode={field.type === 'number' ? 'decimal' : undefined}
      placeholder={field.type === 'url' ? 'https://' : undefined}
      value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
  );
}

/**
 * Renders a form for answering. Controlled: `values` is { [questionId]: value }.
 * `errors` maps question ids to a message shown under that question.
 */
export default function FormRenderer({ form, values, onChange, errors = {}, disabled = false }) {
  return (
    <fieldset disabled={disabled} className="space-y-4">
      {form.fields.map((field) => {
        const idBase = `ff-${field.id}`;
        if (field.type === 'section') {
          return (
            <div key={field.id} className="border-t border-slate-200 pt-4 first:border-t-0 first:pt-0">
              <h2 className="text-lg font-bold text-slate-900">{field.label}</h2>
              {field.description && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{field.description}</p>}
            </div>
          );
        }
        const value = values[field.id];
        const set = (v) => onChange(field.id, v);
        const props = { field, value, onChange: set, idBase };
        const error = errors[field.id];
        return (
          <div key={field.id} className={`rounded-xl bg-white p-4 ring-1 ${error ? 'ring-rose-300' : 'ring-slate-200'}`}>
            <label id={`${idBase}-label`} htmlFor={idBase} className="block text-sm font-semibold text-slate-900">
              {field.label}
              {field.required && <span className="text-rose-600" aria-label="required"> *</span>}
            </label>
            {field.description && <p className="mt-0.5 whitespace-pre-line text-xs text-slate-500">{field.description}</p>}
            <div className="mt-3">
              {field.type === 'multiple_choice' || field.type === 'dropdown' ? (
                <Choice {...props} />
              ) : field.type === 'checkboxes' ? (
                <Checkboxes {...props} />
              ) : field.type === 'linear_scale' ? (
                <Scale {...props} />
              ) : field.type === 'rating' ? (
                <Rating {...props} />
              ) : (
                <Input {...props} />
              )}
            </div>
            {error && <p className="mt-2 text-xs font-medium text-rose-700" role="alert">{error}</p>}
          </div>
        );
      })}
    </fieldset>
  );
}


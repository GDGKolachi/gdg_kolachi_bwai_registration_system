import { useState } from 'react';
import FormRenderer from '../../../../shared/forms/FormRenderer';
import {
  CHOICE_TYPES,
  FIELD_TYPES,
  FORM_TEMPLATES,
  LIMITS,
  changeFieldType,
  duplicateField,
  newField,
} from '../../../../shared/forms/form-schema';

const GROUPS = [...new Set(FIELD_TYPES.map((t) => t.group))];

function TypeSelect({ value, onChange, id }) {
  return (
    <select id={id} className="ui-input" value={value} onChange={(e) => onChange(e.target.value)}>
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {FIELD_TYPES.filter((t) => t.group === g).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

const numOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

function OptionsEditor({ field, set }) {
  const options = field.options ?? [];
  const update = (i, v) => set({ options: options.map((o, j) => (j === i ? v : o)) });
  const remove = (i) => set({ options: options.filter((_, j) => j !== i) });
  const move = (i, d) => {
    const next = [...options];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set({ options: next });
  };
  return (
    <div className="space-y-1.5">
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span aria-hidden className="w-5 shrink-0 text-center text-xs text-slate-400">
            {field.type === 'checkboxes' ? '☐' : field.type === 'dropdown' ? `${i + 1}.` : '◯'}
          </span>
          <input className="ui-input py-1.5" maxLength={LIMITS.option} value={o} aria-label={`Option ${i + 1}`}
            onChange={(e) => update(i, e.target.value)} />
          <button type="button" className="px-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === 0}
            onClick={() => move(i, -1)} aria-label={`Move option ${i + 1} up`}>↑</button>
          <button type="button" className="px-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === options.length - 1}
            onClick={() => move(i, 1)} aria-label={`Move option ${i + 1} down`}>↓</button>
          <button type="button" className="px-1 text-slate-400 hover:text-rose-600 disabled:opacity-30" disabled={options.length === 1}
            onClick={() => remove(i)} aria-label={`Remove option ${i + 1}`}>✕</button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-6 text-sm">
        <button type="button" className="font-semibold text-gdg-blue hover:underline" disabled={options.length >= LIMITS.options}
          onClick={() => set({ options: [...options, `Option ${options.length + 1}`] })}>
          + Add option
        </button>
        {field.type !== 'dropdown' && (
          <label className="flex items-center gap-1.5 text-slate-600">
            <input type="checkbox" checked={!!field.allow_other} onChange={(e) => set({ allow_other: e.target.checked })} />
            Add “Other” with a text box
          </label>
        )}
      </div>
    </div>
  );
}

function FieldSettings({ field, set }) {
  if (CHOICE_TYPES.includes(field.type)) {
    return (
      <>
        <OptionsEditor field={field} set={set} />
        {field.type === 'checkboxes' && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-xs">
            <label className="text-xs text-slate-600">At least
              <input type="number" min={0} className="ui-input mt-1 py-1.5" value={field.min ?? ''} placeholder="Any"
                onChange={(e) => set({ min: numOrNull(e.target.value) })} />
            </label>
            <label className="text-xs text-slate-600">At most
              <input type="number" min={1} className="ui-input mt-1 py-1.5" value={field.max ?? ''} placeholder="Any"
                onChange={(e) => set({ max: numOrNull(e.target.value) })} />
            </label>
          </div>
        )}
      </>
    );
  }
  if (field.type === 'number') {
    return (
      <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
        <label className="text-xs text-slate-600">Minimum
          <input type="number" className="ui-input mt-1 py-1.5" value={field.min ?? ''} placeholder="None"
            onChange={(e) => set({ min: numOrNull(e.target.value) })} />
        </label>
        <label className="text-xs text-slate-600">Maximum
          <input type="number" className="ui-input mt-1 py-1.5" value={field.max ?? ''} placeholder="None"
            onChange={(e) => set({ max: numOrNull(e.target.value) })} />
        </label>
      </div>
    );
  }
  if (field.type === 'linear_scale') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-end gap-2">
          <label className="text-xs text-slate-600">From
            <select className="ui-input mt-1 py-1.5" value={field.min ?? 1} onChange={(e) => set({ min: Number(e.target.value) })}>
              {[0, 1].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">To
            <select className="ui-input mt-1 py-1.5" value={field.max ?? 5} onChange={(e) => set({ max: Number(e.target.value) })}>
              {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-slate-600">Label for {field.min ?? 1}
            <input className="ui-input mt-1 py-1.5" maxLength={60} value={field.min_label ?? ''} placeholder="e.g. Poor"
              onChange={(e) => set({ min_label: e.target.value })} />
          </label>
          <label className="text-xs text-slate-600">Label for {field.max ?? 5}
            <input className="ui-input mt-1 py-1.5" maxLength={60} value={field.max_label ?? ''} placeholder="e.g. Excellent"
              onChange={(e) => set({ max_label: e.target.value })} />
          </label>
        </div>
      </div>
    );
  }
  if (field.type === 'rating') {
    return (
      <label className="text-xs text-slate-600">Stars
        <select className="ui-input mt-1 w-24 py-1.5" value={field.max ?? 5} onChange={(e) => set({ max: Number(e.target.value) })}>
          {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    );
  }
  return null;
}

function FieldCard({ field, index, count, onChange, onMove, onDuplicate, onRemove }) {
  const set = (patch) => onChange({ ...field, ...patch });
  const isSection = field.type === 'section';
  return (
    <li className={`rounded-xl bg-white p-4 ring-1 ${isSection ? 'ring-gdg-blue/40' : 'ring-slate-200'}`}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div>
          <label className="sr-only" htmlFor={`fb-label-${field.id}`}>{isSection ? 'Section title' : 'Question'}</label>
          <input id={`fb-label-${field.id}`} className={`ui-input ${isSection ? 'font-semibold' : ''}`} maxLength={LIMITS.label}
            value={field.label} placeholder={isSection ? 'Section title' : 'Question'} required
            onChange={(e) => set({ label: e.target.value })} />
        </div>
        <TypeSelect id={`fb-type-${field.id}`} value={field.type} onChange={(t) => onChange(changeFieldType(field, t))} />
      </div>
      <input className="ui-input mt-2 py-1.5 text-sm" maxLength={LIMITS.description} value={field.description ?? ''}
        placeholder={isSection ? 'Text under the heading (optional)' : 'Help text (optional)'} aria-label="Help text"
        onChange={(e) => set({ description: e.target.value })} />

      {!isSection && (
        <div className="mt-3">
          <FieldSettings field={field} set={set} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
        <div className="flex items-center gap-1 text-slate-500">
          <span className="mr-1 text-xs tabular-nums">#{index + 1}</span>
          <button type="button" className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-30" disabled={index === 0}
            onClick={() => onMove(-1)} aria-label="Move up">↑</button>
          <button type="button" className="rounded px-2 py-1 hover:bg-slate-100 disabled:opacity-30" disabled={index === count - 1}
            onClick={() => onMove(1)} aria-label="Move down">↓</button>
          <button type="button" className="rounded px-2 py-1 hover:bg-slate-100" onClick={onDuplicate}>Duplicate</button>
          <button type="button" className="rounded px-2 py-1 text-rose-700 hover:bg-rose-50 disabled:opacity-30"
            disabled={count === 1} onClick={onRemove}>Delete</button>
        </div>
        {!isSection && (
          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input type="checkbox" checked={!!field.required} onChange={(e) => set({ required: e.target.checked })} />
            Required
          </label>
        )}
      </div>
    </li>
  );
}

/**
 * Builds the form of a "form" QR action: questions of every type (text,
 * choices, scales, dates, sections), ordering, required, templates and a
 * live preview. Controlled: `form` / `onChange`.
 */
export default function FormBuilder({ form, onChange, hasResponses }) {
  const [preview, setPreview] = useState(false);
  const [previewValues, setPreviewValues] = useState({});
  const [addType, setAddType] = useState('short_text');
  const fields = form.fields;
  const setFields = (next) => onChange({ ...form, fields: next });

  const updateAt = (i, f) => setFields(fields.map((x, j) => (j === i ? f : x)));
  const move = (i, d) => {
    const next = [...fields];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setFields(next);
  };

  return (
    <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 sm:p-5" aria-label="Form questions">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800">Form</h3>
        <div className="flex flex-wrap items-center gap-2">
          {!hasResponses && (
            <select className="ui-input w-auto py-1.5 text-sm" value="" aria-label="Start from a template"
              onChange={(e) => {
                const t = FORM_TEMPLATES.find((x) => x.key === e.target.value);
                if (t) onChange(t.form());
              }}>
              <option value="">Start from a template…</option>
              {FORM_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          )}
          <button type="button" className="ui-btn-secondary py-1.5 text-sm" onClick={() => setPreview((p) => !p)}>
            {preview ? 'Back to editing' : 'Preview'}
          </button>
        </div>
      </div>
      {hasResponses && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
          This form already has responses. They keep the questions as they were answered; changes apply to new responses.
        </p>
      )}

      {preview ? (
        <div className="mt-4">
          {form.intro && <p className="mb-4 whitespace-pre-line text-sm text-slate-700">{form.intro}</p>}
          <FormRenderer form={form} values={previewValues}
            onChange={(id, v) => setPreviewValues((p) => ({ ...p, [id]: v }))} />
          <p className="mt-3 text-xs text-slate-500">Preview only: nothing is sent.</p>
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-3">
            <label className="text-xs font-semibold text-slate-600">Introduction (optional)
              <textarea className="ui-input mt-1 min-h-16 font-normal" maxLength={LIMITS.intro} value={form.intro ?? ''}
                placeholder="Shown above the questions"
                onChange={(e) => onChange({ ...form, intro: e.target.value })} />
            </label>
          </div>

          <ol className="mt-4 space-y-3">
            {fields.map((f, i) => (
              <FieldCard key={f.id} field={f} index={i} count={fields.length}
                onChange={(next) => updateAt(i, next)}
                onMove={(d) => move(i, d)}
                onDuplicate={() => setFields([...fields.slice(0, i + 1), duplicateField(f), ...fields.slice(i + 1)])}
                onRemove={() => setFields(fields.filter((_, j) => j !== i))} />
            ))}
          </ol>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="w-48"><TypeSelect id="fb-add-type" value={addType} onChange={setAddType} /></div>
            <button type="button" className="ui-btn-secondary" disabled={fields.length >= LIMITS.fields}
              onClick={() => setFields([...fields, newField(addType)])}>
              + Add {addType === 'section' ? 'section' : 'question'}
            </button>
          </div>

          <div className="mt-5 grid gap-3 border-t border-slate-200 pt-4">
            <label className="text-xs font-semibold text-slate-600">Message after submitting (optional)
              <input className="ui-input mt-1 font-normal" maxLength={LIMITS.description} value={form.confirmation ?? ''}
                placeholder="Thanks! Your response has been recorded."
                onChange={(e) => onChange({ ...form, confirmation: e.target.value })} />
            </label>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={!!form.allow_edit}
                onChange={(e) => onChange({ ...form, allow_edit: e.target.checked })} />
              <span>
                Let people edit their response while the form is open
                <span className="block text-xs text-slate-500">Good for submissions that can be improved until a deadline. Earlier answers are kept.</span>
              </span>
            </label>
          </div>
        </>
      )}
    </section>
  );
}

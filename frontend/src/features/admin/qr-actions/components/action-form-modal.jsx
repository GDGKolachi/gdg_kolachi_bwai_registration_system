import { useEffect, useState } from 'react';
import FormBuilder from './form-builder';
import { emptyForm } from '../../../../shared/forms/form-schema';
import {
  ACTION_TYPES,
  REGISTRATION_STATUSES,
  SCANNER_ROLE_OPTIONS,
  defaultRules,
} from '../qr-actions-constants';

/** ISO string -> value for <input type="datetime-local"> in the viewer's time zone. */
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

function toggle(list, value) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/**
 * Add or edit a QR action. `action` is null for a new one. `hasScans` locks
 * the type, since the backend refuses a type change once anything was scanned.
 */
export default function ActionFormModal({ action, hasScans, otherActions, busy, onSubmit, onClose }) {
  const [form, setForm] = useState(() => ({
    name: action?.name ?? '',
    description: action?.description ?? '',
    type: action?.type ?? 'booth',
    points: action?.points ?? 0,
    rules: action?.rules ?? defaultRules('booth'),
    form: action?.form ?? emptyForm(),
  }));
  const isForm = form.type === 'form';

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const setRule = (key, value) => setForm((f) => ({ ...f, rules: { ...f.rules, [key]: value } }));

  const changeType = (type) =>
    setForm((f) => ({
      ...f,
      type,
      // A fresh action picks up the new type's defaults; an existing one keeps its rules.
      rules: action
        ? { ...f.rules, self_scan: type === 'form' ? true : type === 'check_in' ? false : f.rules.self_scan }
        : defaultRules(type),
    }));

  const prereqs = form.rules.prerequisites ?? [];
  const setPrereq = (actionId, minCount) => {
    const rest = prereqs.filter((p) => p.action_id !== actionId);
    setRule('prerequisites', minCount > 0 ? [...rest, { action_id: actionId, min_count: minCount }] : rest);
  };

  const submit = (e) => {
    e.preventDefault();
    onSubmit({
      name: form.name.trim(),
      description: form.description.trim(),
      type: form.type,
      points: Number(form.points) || 0,
      rules: {
        ...form.rules,
        max_per_attendee: Number(form.rules.max_per_attendee) || 0,
        capacity: form.rules.capacity ? Number(form.rules.capacity) : null,
      },
      ...(isForm ? { form: form.form } : {}),
    });
  };

  const typeHint = ACTION_TYPES.find((t) => t.value === form.type)?.hint;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className={`ui-card max-h-[92vh] w-full ${isForm ? 'max-w-3xl' : 'max-w-2xl'} overflow-y-auto rounded-b-none rounded-t-2xl p-5 shadow-2xl sm:rounded-2xl sm:p-8`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={action ? 'Edit QR action' : 'New QR action'}
      >
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          {action ? `Edit “${action.name}”` : 'New QR action'}
        </h2>
        {action && (
          <p className="mt-1 text-sm text-slate-500">
            Saving creates version {action.version + 1}. Scans already recorded keep the version they were judged under.
          </p>
        )}

        <form onSubmit={submit} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="ui-label-sentence" htmlFor="qa-name">Name</label>
              <input id="qa-name" className="ui-input" required maxLength={120} value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Google Cloud booth" />
            </div>
            <div>
              <label className="ui-label-sentence" htmlFor="qa-type">Type</label>
              <select id="qa-type" className="ui-input" value={form.type} disabled={hasScans}
                onChange={(e) => changeType(e.target.value)}>
                {ACTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                {hasScans ? 'Fixed: this action already has scans.' : typeHint}
              </p>
            </div>
          </div>

          <div>
            <label className="ui-label-sentence" htmlFor="qa-desc">Description (optional)</label>
            <textarea id="qa-desc" className="ui-input min-h-16" maxLength={2000} value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </div>

          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="sr-only">Limits</legend>
            <div>
              <label className="ui-label-sentence" htmlFor="qa-max">{isForm ? 'Responses per person' : 'Times per person'}</label>
              <input id="qa-max" type="number" min={0} max={1000} className="ui-input" value={form.rules.max_per_attendee}
                onChange={(e) => setRule('max_per_attendee', e.target.value)} />
              <p className="mt-1 text-xs text-slate-500">0 = no limit</p>
            </div>
            <div>
              <label className="ui-label-sentence" htmlFor="qa-cap">Capacity in total</label>
              <input id="qa-cap" type="number" min={1} className="ui-input" value={form.rules.capacity ?? ''}
                onChange={(e) => setRule('capacity', e.target.value)} placeholder="No limit" />
            </div>
            <div>
              <label className="ui-label-sentence" htmlFor="qa-points">Points</label>
              <input id="qa-points" type="number" min={0} max={100000} className="ui-input" value={form.points}
                onChange={(e) => setForm((f) => ({ ...f, points: e.target.value }))} />
            </div>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-slate-800">Open between (optional)</legend>
            <div>
              <label className="ui-label-sentence" htmlFor="qa-from">From</label>
              <input id="qa-from" type="datetime-local" className="ui-input" value={toLocalInput(form.rules.window_start)}
                onChange={(e) => setRule('window_start', fromLocalInput(e.target.value))} />
            </div>
            <div>
              <label className="ui-label-sentence" htmlFor="qa-to">Until</label>
              <input id="qa-to" type="datetime-local" className="ui-input" value={toLocalInput(form.rules.window_end)}
                onChange={(e) => setRule('window_end', fromLocalInput(e.target.value))} />
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-800">Registration statuses allowed</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {REGISTRATION_STATUSES.map((s) => (
                <label key={s} className="flex items-center gap-2 text-sm capitalize text-slate-700">
                  <input type="checkbox" checked={form.rules.allowed_statuses.includes(s)}
                    onChange={() => setRule('allowed_statuses', toggle(form.rules.allowed_statuses, s))} />
                  {s}
                </label>
              ))}
            </div>
          </fieldset>

          {isForm && (
            <FormBuilder form={form.form} hasResponses={hasScans}
              onChange={(next) => setForm((f) => ({ ...f, form: next }))} />
          )}

          {!isForm && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-800">Who may scan</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {SCANNER_ROLE_OPTIONS.map((r) => (
                <label key={r.value} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={form.rules.scanner_roles.includes(r.value)}
                    onChange={() => setRule('scanner_roles', toggle(form.rules.scanner_roles, r.value))} />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>
          )}

          {isForm ? (
            <div className="rounded-lg bg-slate-50 px-3 py-3 ring-1 ring-slate-200">
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={form.rules.require_checked_in !== false}
                  onChange={(e) => setRule('require_checked_in', e.target.checked)} />
                <span>
                  Only after check-in
                  <span className="block text-xs text-slate-500">
                    {form.rules.require_checked_in !== false
                      ? 'Attendees can respond once they are checked in at the event.'
                      : 'Anyone with an allowed registration status can respond, before or without checking in: good for pre-event surveys or remote submissions.'}
                  </span>
                </span>
              </label>
              <p className="mt-2 text-xs text-slate-500">
                Attendees open the form by scanning its QR (in the action’s details) or with its link. Each response is saved to their profile.
              </p>
            </div>
          ) : form.type !== 'check_in' && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
              Only works after the attendee is checked in. Check-in at the entrance unlocks every other action.
            </p>
          )}

          {form.type !== 'check_in' && !isForm && (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={!!form.rules.self_scan}
                onChange={(e) => setRule('self_scan', e.target.checked)} />
              <span>
                Attendees can self-scan
                <span className="block text-xs text-slate-500">
                  Print the station QR (in the action&apos;s details) at the booth. Attendees scan it from their My Event page.
                </span>
              </span>
            </label>
          )}

          {otherActions.length > 0 && (
            <fieldset>
              <legend className="mb-1 text-sm font-semibold text-slate-800">Needs first (optional)</legend>
              <p className="mb-2 text-xs text-slate-500">How many times each other action must be done before this one counts.</p>
              <div className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                {otherActions.map((o) => {
                  const current = prereqs.find((p) => p.action_id === o.id)?.min_count ?? 0;
                  return (
                    <div key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 truncate text-slate-700">{o.name}</span>
                      <input type="number" min={0} max={1000} aria-label={`Times ${o.name} is needed`}
                        className="ui-input w-24 shrink-0" value={current}
                        onChange={(e) => setPrereq(o.id, Number(e.target.value) || 0)} />
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <button type="button" className="ui-btn-secondary w-full sm:w-auto" onClick={onClose}>Cancel</button>
            <button type="submit" className="ui-btn-primary w-full sm:w-auto" disabled={busy}>
              {busy ? 'Saving…' : action ? 'Save changes' : 'Create as draft'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

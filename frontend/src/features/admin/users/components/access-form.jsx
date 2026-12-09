import { useMemo, useState } from 'react';
import { ROLES, ROLE_OPTIONS, roleBadgeClass } from '../../auth/roles';
import { PERMISSION_GROUPS, presetFor, requiredBy, withImplied } from '../../auth/permissions';
import { sameSet } from '../access-form-state';

/**
 * Account details plus its access rules: a role preset, the permissions that
 * preset ticks (changeable one by one), which events they work on and when
 * the access ends.
 */
export default function AccessForm({ form, setForm, events, editing, isSelf, errors }) {
  const [showAll, setShowAll] = useState(false);
  const preset = useMemo(() => presetFor(form.role), [form.role]);
  const custom = form.role !== ROLES.SUPER_ADMIN && !sameSet(form.permissions, preset);
  const forced = requiredBy(form.permissions);
  const locked = isSelf || form.role === ROLES.SUPER_ADMIN;
  // An outside account: it must name its events and must end.
  const isPartner = form.role === ROLES.HIRING_PARTNER;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const pickRole = (role) => set({ role, permissions: presetFor(role) });
  const toggle = (key) => {
    const has = form.permissions.includes(key);
    set({ permissions: withImplied(has ? form.permissions.filter((p) => p !== key) : [...form.permissions, key]) });
  };
  const toggleEvent = (id) => set({
    event_ids: form.event_ids.includes(id) ? form.event_ids.filter((e) => e !== id) : [...form.event_ids, id],
  });
  const shownEvents = showAll ? events : events.slice(0, 6);

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="ui-label-sentence" htmlFor="u-name">Name</label>
          <input id="u-name" className="ui-input" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          {errors.name && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.name}</div>}
        </div>
        <div>
          <label className="ui-label-sentence" htmlFor="u-email">Email</label>
          <input id="u-email" type="email" className="ui-input" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          {errors.email && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.email}</div>}
        </div>
        <div className="sm:col-span-2">
          <label className="ui-label-sentence" htmlFor="u-pass">
            Password {editing ? '(leave blank to keep the current one)' : ''}
          </label>
          <input id="u-pass" type="password" autoComplete="new-password" className="ui-input" value={form.password}
            onChange={(e) => set({ password: e.target.value })} placeholder="At least 8 characters" />
          {errors.password && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.password}</div>}
        </div>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-slate-900">Role</h3>
        <p className="text-xs text-slate-500">A starting set of permissions. Change any of them below.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Role">
          {ROLE_OPTIONS.map((opt) => (
            <button key={opt.value} type="button" role="radio" aria-checked={form.role === opt.value}
              disabled={editing && isSelf}
              onClick={() => pickRole(opt.value)}
              className={`rounded-xl p-3 text-left ring-1 transition disabled:cursor-not-allowed disabled:opacity-60 ${
                form.role === opt.value ? 'bg-gdg-blue/5 ring-2 ring-gdg-blue' : 'bg-white ring-slate-200 hover:bg-slate-50'
              }`}>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${roleBadgeClass(opt.value)}`}>{opt.label}</span>
              <span className="mt-1.5 block text-xs leading-relaxed text-slate-600">{opt.description}</span>
            </button>
          ))}
        </div>
        {editing && isSelf && <p className="mt-2 text-xs text-slate-500">You cannot change your own role or access.</p>}
      </section>

      <section>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Permissions</h3>
          {custom ? (
            <button type="button" className="text-xs font-semibold text-gdg-blue hover:underline" onClick={() => set({ permissions: preset })}>
              Reset to role
            </button>
          ) : (
            <span className="text-xs text-slate-500">{form.role === ROLES.SUPER_ADMIN ? 'Super Admins always have everything' : 'Same as the role'}</span>
          )}
        </div>
        <div className="mt-2 space-y-3">
          {PERMISSION_GROUPS.map((g) => (
            <fieldset key={g.label} className="rounded-xl bg-slate-50/70 p-3 ring-1 ring-slate-200">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.label}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {g.items.map((item) => {
                  const on = form.role === ROLES.SUPER_ADMIN || form.permissions.includes(item.key);
                  const isForced = forced.has(item.key);
                  return (
                    <label key={item.key} className={`flex items-start gap-2 rounded-lg p-1.5 text-sm ${locked || isForced ? 'opacity-70' : 'cursor-pointer hover:bg-white'}`}>
                      <input type="checkbox" className="mt-0.5" checked={on} disabled={locked || isForced}
                        onChange={() => toggle(item.key)} />
                      <span>
                        <span className="font-medium text-slate-800">{item.label}</span>
                        <span className="block text-xs text-slate-500">
                          {item.description}{isForced ? ' Needed by another permission.' : ''}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      {!isSelf && (
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">Events</h3>
            <p className="text-xs text-slate-500">
              {isPartner
                ? 'Required. A hiring partner sees candidates for these events only.'
                : 'Limit check-in, scanning and the candidates sheet to some events. Leave all unticked for every event.'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {shownEvents.map((e) => {
                const on = form.event_ids.includes(e.id);
                return (
                  <button key={e.id} type="button" aria-pressed={on} onClick={() => toggleEvent(e.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 ${on ? 'bg-gdg-blue text-white ring-gdg-blue' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'}`}>
                    {e.title}
                  </button>
                );
              })}
              {events.length > 6 && (
                <button type="button" className="text-xs font-semibold text-gdg-blue" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? 'Fewer' : `All ${events.length} events`}
                </button>
              )}
            </div>
            <p className="mt-1.5 text-xs font-medium text-slate-600">
              {form.event_ids.length
                ? `Limited to ${form.event_ids.length} event${form.event_ids.length > 1 ? 's' : ''}`
                : isPartner ? 'No event chosen yet' : 'Every event'}
            </p>
            {errors.event_ids && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.event_ids}</div>}
          </div>
          <div>
            <label className="ui-label-sentence" htmlFor="u-exp">Access ends</label>
            <input id="u-exp" type="datetime-local" className="ui-input" value={form.access_expires_at}
              onChange={(e) => set({ access_expires_at: e.target.value })} />
            <p className="mt-1 text-xs text-slate-500">
              {isPartner
                ? 'Required. A week or two after the event is usually enough.'
                : 'Optional. For volunteers and mentors, set it to the end of the event.'}
            </p>
            {errors.access_expires_at && <div className="mt-1 text-xs font-medium text-gdg-red">{errors.access_expires_at}</div>}
          </div>
          <div>
            <label className="ui-label-sentence" htmlFor="u-note">Note</label>
            <input id="u-note" className="ui-input" maxLength={300} value={form.access_note}
              onChange={(e) => set({ access_note: e.target.value })} placeholder="e.g. Mentor, tables 3 and 4" />
          </div>
        </section>
      )}
    </div>
  );
}

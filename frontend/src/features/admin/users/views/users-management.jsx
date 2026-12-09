import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useUsers, useCreateUser, useUpdateUser, useDeleteUser, useUserActivity } from '../users-repository';
import { useAdminEvents } from '../../event-management/admin-event-repository';
import { useCurrentUser } from '../../auth/use-current-user';
import { ROLES, roleLabel, roleBadgeClass } from '../../auth/roles';
import { PERMISSIONS, PERMISSION_LABELS } from '../../auth/permissions';
import AccessForm from '../components/access-form';
import { formFrom, payloadFrom } from '../access-form-state';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const when = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';

function accessSummary(u) {
  if (u.role === ROLES.SUPER_ADMIN) return 'Everything';
  const n = u.permissions.length;
  return `${u.custom_permissions ? 'Custom · ' : ''}${n} of ${PERMISSIONS.length} permissions`;
}

function expiryState(u) {
  if (!u.access_expires_at) return null;
  const expired = new Date(u.access_expires_at).getTime() <= Date.now();
  return { expired, text: `${expired ? 'Expired' : 'Ends'} ${when(u.access_expires_at)}` };
}

const ACTIVITY_TEXT = {
  'qr_action.scan': (a) => `Scanned ${a.action_name ?? 'an action'}`,
  'qr_action.voided': (a) => `Voided a ${a.action_name ?? ''} scan`.replace('  ', ' '),
  'checkin.checked_in': () => 'Checked in',
  'checkin.undone': () => 'Undid check-in',
  'registration.status_changed': () => 'Changed registration status',
  'note.written': () => 'Wrote a note',
  'pool.candidate': (a) => `Recommended for ${a.action_name}`,
  'pool.active': (a) => `Made active in ${a.action_name}`,
  'pool.left': (a) => `Removed from ${a.action_name}`,
};
const describe = (a) => (ACTIVITY_TEXT[a.kind] ?? ((x) => x.kind.replace(/[._]/g, ' ')))(a);

/** What one person has done in the panel: scans, check-ins, notes, recommendations. */
function ActivityPanel({ user, onClose }) {
  const { data, isLoading } = useUserActivity(user.id);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose} role="presentation">
      <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={`Activity of ${user.name}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-slate-900">{user.name}</h2>
            <p className="text-xs text-slate-500">Last signed in {when(user.last_login_at)}</p>
          </div>
          <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={onClose}>Close</button>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[['Scans', user.scans], ['Check-ins', user.checkins], ['Notes', user.notes], ['Recommended', user.recommendations]].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-slate-50 px-2 py-2 ring-1 ring-slate-200">
              <div className="text-lg font-bold tabular-nums text-slate-900">{v}</div>
              <div className="text-[0.65rem] text-slate-500">{l}</div>
            </div>
          ))}
        </div>
        <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-800">Recent activity</h3>
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : !data?.length ? (
          <p className="text-sm text-slate-500">Nothing yet.</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {data.map((a) => (
              <li key={`${a.kind}-${a.id}`} className="py-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 text-slate-800">
                    {describe(a)}{' · '}
                    <Link to={`/admin/attendees/${a.attendee_id}`} className="font-medium text-gdg-blue">{a.attendee_name}</Link>
                  </span>
                  <time className="shrink-0 text-xs tabular-nums text-slate-400">{when(a.at)}</time>
                </div>
                {(a.event_title || a.reason || a.detail) && (
                  <p className="mt-0.5 truncate text-xs text-slate-500" title={a.reason || a.detail || ''}>
                    {[a.event_title, a.result === 'rejected' ? `refused: ${a.reason}` : a.kind.startsWith('pool.') ? a.reason : null, a.kind === 'note.written' ? a.detail : null].filter(Boolean).join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </aside>
    </div>
  );
}

/** Admin accounts and their access rules. Super admins (users.manage) only. */
export default function UsersManagement() {
  const { user: me } = useCurrentUser();
  const { data: users = [], isLoading } = useUsers();
  const { data: eventsRaw } = useAdminEvents();
  const events = useMemo(() => (Array.isArray(eventsRaw) ? eventsRaw : eventsRaw?.data || []), [eventsRaw]);
  const eventTitle = useMemo(() => Object.fromEntries(events.map((e) => [e.id, e.title])), [events]);
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const deleteMutation = useDeleteUser();

  const [editing, setEditing] = useState(null); // null closed, 'new', or a user
  const [form, setForm] = useState(formFrom(null));
  const [errors, setErrors] = useState({});
  const [watching, setWatching] = useState(null);
  const [roleFilter, setRoleFilter] = useState('all');

  const isSelf = editing && editing !== 'new' && editing.id === me?.id;
  const shown = roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);

  const open = (u) => { setEditing(u ?? 'new'); setForm(formFrom(u)); setErrors({}); };

  const validate = () => {
    const errs = {};
    if (!form.name.trim()) errs.name = 'Name is required';
    if (!form.email.trim()) errs.email = 'Email is required';
    if (editing === 'new' && !form.password) errs.password = 'Password is required';
    if (form.password && form.password.length < 8) errs.password = 'At least 8 characters';
    if (form.access_expires_at && new Date(form.access_expires_at).getTime() <= Date.now()) {
      errs.access_expires_at = 'Pick a time in the future';
    }
    if (form.role === ROLES.HIRING_PARTNER && !isSelf) {
      if (form.event_ids.length === 0) errs.event_ids = 'Choose at least one event for a hiring partner';
      if (!form.access_expires_at) errs.access_expires_at = 'Set when this hiring partner\u2019s access ends';
    }
    return errs;
  };

  const submit = async (e) => {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) return;
    const data = payloadFrom(form, { editing: editing !== 'new', isSelf });
    try {
      if (editing === 'new') {
        await createMutation.mutateAsync(data);
        toast.success(`Account created for ${data.name}`);
      } else {
        await updateMutation.mutateAsync({ id: editing.id, data });
        toast.success('Account updated');
      }
      setEditing(null);
    } catch (err) {
      const m = err.response?.data?.message;
      toast.error(Array.isArray(m) ? m.join(', ') : m || 'Could not save the account');
    }
  };

  const remove = async (u) => {
    if (!confirm(`Delete ${u.name}'s account? Their past scans and notes stay, with their name.`)) return;
    try {
      await deleteMutation.mutateAsync(u.id);
      toast.success('Account deleted');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete the account');
    }
  };

  if (isLoading) return <div className="py-24 text-center text-sm text-slate-500">Loading accounts…</div>;

  const counts = users.reduce((m, u) => ({ ...m, [u.role]: (m[u.role] ?? 0) + 1 }), {});

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="admin-page-head mb-0">
          <h1>Users &amp; Access</h1>
          <p>One account per person, so every scan, note and recommendation shows who made it.</p>
        </div>
        <button type="button" className="ui-btn-primary w-full shrink-0 sm:w-auto" onClick={() => open(null)}>+ New account</button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by role">
        {[['all', `All (${users.length})`], ...[ROLES.SUPER_ADMIN, ROLES.ORGANIZER, ROLES.MENTOR, ROLES.VOLUNTEER].map((r) => [r, `${roleLabel(r)} (${counts[r] ?? 0})`])].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={roleFilter === key} onClick={() => setRoleFilter(key)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${roleFilter === key ? 'bg-gdg-blue text-white ring-gdg-blue' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="ui-table-wrap">
        <table className="ui-table min-w-[56rem]">
          <thead>
            <tr>
              <th>Person</th>
              <th>Access</th>
              <th>Events</th>
              <th>Activity</th>
              <th>Last seen</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => {
              const exp = expiryState(u);
              return (
                <tr key={u.id} className={exp?.expired ? 'opacity-60' : ''}>
                  <td>
                    <div className="font-semibold text-slate-900">{u.name}{u.id === me?.id ? ' (you)' : ''}</div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                    {u.access_note && <div className="mt-0.5 text-xs italic text-slate-500">{u.access_note}</div>}
                  </td>
                  <td>
                    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${roleBadgeClass(u.role)}`}>{roleLabel(u.role)}</span>
                    <div className="mt-1 text-xs text-slate-500" title={u.permissions.map((p) => PERMISSION_LABELS[p] ?? p).join(', ')}>
                      {accessSummary(u)}
                    </div>
                    {exp && <div className={`text-xs font-medium ${exp.expired ? 'text-rose-700' : 'text-amber-700'}`}>{exp.text}</div>}
                  </td>
                  <td className="max-w-[14rem] text-xs text-slate-600">
                    {u.event_ids ? u.event_ids.map((id) => eventTitle[id] ?? 'Removed event').join(', ') : 'Every event'}
                  </td>
                  <td className="text-xs text-slate-600">
                    <button type="button" className="text-left hover:text-gdg-blue" onClick={() => setWatching(u)}>
                      {plural(u.scans, 'scan')} · {plural(u.checkins, 'check-in')}
                      <br />
                      {plural(u.notes, 'note')} · {u.recommendations} recommended
                    </button>
                  </td>
                  <td className="text-xs text-slate-600">
                    <div>{u.last_login_at ? `Signed in ${when(u.last_login_at)}` : 'Never signed in'}</div>
                    {u.last_action_at && <div className="text-slate-400">Last action {when(u.last_action_at)}</div>}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => setWatching(u)}>Activity</button>
                      <button type="button" className="ui-btn-secondary !px-3 !py-1.5 text-xs" onClick={() => open(u)}>Edit</button>
                      {u.id !== me?.id && (
                        <button type="button" className="ui-btn-danger !px-3 !py-1.5 text-xs" onClick={() => remove(u)}>Delete</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No accounts here yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setEditing(null)} role="presentation">
          <form onSubmit={submit} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true"
            className="ui-card flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-b-none rounded-t-2xl shadow-2xl sm:rounded-2xl">
            <h2 className="border-b border-slate-100 px-5 py-4 text-xl font-bold tracking-tight text-slate-900 sm:px-6">
              {editing === 'new' ? 'New account' : `Edit ${editing.name}`}
            </h2>
            <div className="overflow-y-auto px-5 py-5 sm:px-6">
              <AccessForm form={form} setForm={setForm} events={events} editing={editing !== 'new'} isSelf={isSelf} errors={errors} />
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-100 px-5 py-4 sm:px-6">
              <button type="button" className="ui-btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="ui-btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
                {editing === 'new' ? 'Create account' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {watching && <ActivityPanel user={watching} onClose={() => setWatching(null)} />}
    </div>
  );
}

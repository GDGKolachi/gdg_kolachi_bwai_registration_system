import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAdminEvents } from '../../event-management/admin-event-repository';
import {
  useCreateQrAction,
  useDeleteQrAction,
  useEventQrActions,
  useSetQrActionState,
  useUpdateQrAction,
} from '../qr-actions-repository';
import { STATE_ACTIONS, STATE_STYLES, typeLabel } from '../qr-actions-constants';
import ActionFormModal from '../components/action-form-modal';
import ActionDetailPanel from '../components/action-detail-panel';
import ConfirmDialog from '../../credits/components/confirm-dialog';

const errorText = (err, fallback) => err.response?.data?.message || fallback;

function ruleSummary(a) {
  const r = a.rules;
  const parts = [r.max_per_attendee === 0 ? 'No per-person limit' : `${r.max_per_attendee}× per person`];
  if (r.capacity) parts.push(`${r.capacity} total`);
  if (r.prerequisites?.length) parts.push(`${r.prerequisites.length} prerequisite${r.prerequisites.length > 1 ? 's' : ''}`);
  if (r.window_start || r.window_end) parts.push('time window');
  if (a.type === 'form' && r.require_checked_in === false) parts.push('no check-in needed');
  return parts.join(' · ');
}

/** Organizers add, change, pause, archive and delete the QR actions of an event. */
export default function QrActionsManager() {
  const { data: events } = useAdminEvents();
  const eventList = Array.isArray(events) ? events : events?.data || [];
  const [eventId, setEventId] = useState('');
  const { data: actions, isLoading } = useEventQrActions(eventId);

  const create = useCreateQrAction();
  const update = useUpdateQrAction();
  const setState = useSetQrActionState();
  const remove = useDeleteQrAction();

  const [editing, setEditing] = useState(null); // null | 'new' | action
  const [expanded, setExpanded] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind: 'archive' | 'delete', action }

  const list = actions ?? [];

  const save = async (data) => {
    try {
      if (editing === 'new') {
        await create.mutateAsync({ eventId, data });
        toast.success('Created as draft. Activate it when scanning should start.');
      } else {
        await update.mutateAsync({ id: editing.id, data });
        toast.success('Saved');
      }
      setEditing(null);
    } catch (err) {
      toast.error(errorText(err, 'Could not save'));
    }
  };

  const changeState = async (action, state) => {
    try {
      await setState.mutateAsync({ id: action.id, state });
      toast.success(`${action.name}: ${state}`);
    } catch (err) {
      toast.error(errorText(err, 'Could not change state'));
    }
  };

  const runConfirm = async () => {
    const { kind, action } = confirm;
    try {
      if (kind === 'delete') {
        await remove.mutateAsync(action.id);
        toast.success('Deleted');
      } else {
        await setState.mutateAsync({ id: action.id, state: 'archived' });
        toast.success('Archived. Its scans stay in attendee history.');
      }
      setConfirm(null);
    } catch (err) {
      toast.error(errorText(err, 'Could not complete that'));
      setConfirm(null);
    }
  };

  return (
    <div>
      <div className="admin-page-head">
        <h1>QR actions</h1>
        <p>
          What a scan means at each event: check-in, sessions, booths, swag, meals, raffles. Volunteers pick an
          active action on the <Link to="/admin/action-scan" className="font-semibold text-gdg-blue">Action scanner</Link>.
        </p>
      </div>

      <div className="ui-card mb-6 flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:p-6">
        <div className="min-w-0 flex-1">
          <label className="ui-label" htmlFor="qa-event">Event</label>
          <select id="qa-event" className="ui-input" value={eventId} onChange={(e) => { setEventId(e.target.value); setExpanded(null); }}>
            <option value="">Select event</option>
            {eventList.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.title}{ev.date ? ` — ${ev.date}` : ''}</option>
            ))}
          </select>
        </div>
        <button type="button" className="ui-btn-primary" disabled={!eventId} onClick={() => setEditing('new')}>
          Add action
        </button>
      </div>

      {!eventId ? (
        <div className="ui-card p-8 text-center text-sm text-slate-500">Select an event to manage its QR actions.</div>
      ) : isLoading ? (
        <div className="ui-card p-8 text-center text-sm text-slate-500">Loading…</div>
      ) : list.length === 0 ? (
        <div className="ui-card p-8 text-center text-sm text-slate-500">
          No actions yet. Add one for each thing you want to record with a scan.
        </div>
      ) : (
        <ul className="space-y-3">
          {list.map((a) => {
            const hasScans = a.attempt_count > 0;
            return (
              <li key={a.id} className="ui-card overflow-hidden">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <button type="button" className="min-w-0 text-left" onClick={() => setExpanded(expanded === a.id ? null : a.id)}
                    aria-expanded={expanded === a.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{a.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATE_STYLES[a.state]}`}>{a.state}</span>
                      <span className="text-xs text-slate-500">{typeLabel(a.type)} · v{a.version}</span>
                    </div>
                    <div className="mt-1 text-sm text-slate-500">
                      {ruleSummary(a)} · <span className="tabular-nums">{a.accepted_count}</span> accepted
                    </div>
                  </button>
                  <div className="flex flex-wrap gap-2">
                    {STATE_ACTIONS[a.state].map((s) => (
                      <button key={s.to} type="button" className="ui-btn-secondary" onClick={() => changeState(a, s.to)}>
                        {s.label}
                      </button>
                    ))}
                    {a.state !== 'archived' && (
                      <button type="button" className="ui-btn-secondary" onClick={() => setEditing(a)}>Edit</button>
                    )}
                    {a.state !== 'archived' && hasScans && (
                      <button type="button" className="ui-btn-secondary" onClick={() => setConfirm({ kind: 'archive', action: a })}>
                        Archive
                      </button>
                    )}
                    {!hasScans && (
                      <button type="button" className="ui-btn-danger" onClick={() => setConfirm({ kind: 'delete', action: a })}>
                        Delete
                      </button>
                    )}
                  </div>
                </div>
                {expanded === a.id && <ActionDetailPanel actionId={a.id} />}
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <ActionFormModal
          action={editing === 'new' ? null : editing}
          hasScans={editing !== 'new' && editing.attempt_count > 0}
          otherActions={list.filter((o) => o.id !== editing?.id && o.state !== 'archived')}
          busy={create.isPending || update.isPending}
          onSubmit={save}
          onClose={() => setEditing(null)}
        />
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'delete' ? `Delete “${confirm.action.name}”?` : `Archive “${confirm.action.name}”?`}
          confirmLabel={confirm.kind === 'delete' ? 'Delete' : 'Archive'}
          danger={confirm.kind === 'delete'}
          busy={remove.isPending || setState.isPending}
          onConfirm={runConfirm}
          onCancel={() => setConfirm(null)}
        >
          {confirm.kind === 'delete'
            ? 'Nobody has scanned this action, so it can be removed completely. This cannot be undone.'
            : 'It stops accepting scans and becomes read-only. Its scans stay in attendee history, and you can restore it later.'}
        </ConfirmDialog>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useCreatePool, usePoolMembers, useTalentPools, useUpdatePool } from '../attendees-repository';
import { POOL_STATE_LABELS, POOL_STATE_STYLES, shortDate } from '../attendees-labels';

const errorText = (err, fallback) => {
  const m = err.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || fallback;
};

function Members({ poolId }) {
  const { data, isLoading } = usePoolMembers(poolId);
  if (isLoading) return <p className="px-4 py-4 text-sm text-slate-500">Loading…</p>;
  if (!data?.length) {
    return (
      <p className="px-4 py-4 text-sm text-slate-500">
        Nobody yet. Add people from their <Link to="/admin/attendees" className="font-semibold text-gdg-blue">attendee profile</Link>.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 border-t border-slate-100">
      {data.map((m) => (
        <li key={m.attendee_id} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
          <div className="min-w-0">
            <Link to={`/admin/attendees/${m.attendee_id}`} className="font-semibold text-slate-900 hover:text-gdg-blue">{m.name}</Link>
            <span className="text-slate-500"> · {m.university_org || m.email} · attended {m.events_attended}</span>
            <div className="truncate text-xs text-slate-500" title={m.reason}>“{m.reason}” · {m.decided_by_name ?? 'Unknown'}, {shortDate(m.decided_at)}</div>
          </div>
          <span className={`justify-self-start rounded-full px-2 py-0.5 text-xs font-medium sm:justify-self-end ${POOL_STATE_STYLES[m.state]}`}>
            {POOL_STATE_LABELS[m.state]}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Groups of people organizers draw on: ambassadors, volunteers, speakers, and any others they add. */
export default function TalentPools() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: pools, isLoading } = useTalentPools(showArchived);
  const create = useCreatePool();
  const update = useUpdatePool();
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState({ name: '', description: '' });

  const submit = async (e) => {
    e.preventDefault();
    try {
      await create.mutateAsync({ name: form.name.trim(), description: form.description.trim() || undefined });
      setForm({ name: '', description: '' });
      toast.success('Pool created');
    } catch (err) {
      toast.error(errorText(err, 'Could not create the pool'));
    }
  };

  const toggleArchive = async (pool) => {
    try {
      await update.mutateAsync({ id: pool.id, data: { archived: !pool.archived_at } });
      toast.success(pool.archived_at ? 'Pool restored' : 'Pool archived');
    } catch (err) {
      toast.error(errorText(err, 'Could not update the pool'));
    }
  };

  return (
    <div>
      <div className="admin-page-head">
        <h1>Talent pools</h1>
        <p>People to draw on for future roles. Every addition or removal is made from an attendee profile, with a reason.</p>
      </div>

      <form onSubmit={submit} className="ui-card mb-6 grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end sm:p-5">
        <div>
          <label className="ui-label" htmlFor="pool-name">New pool</label>
          <input id="pool-name" className="ui-input" maxLength={80} value={form.name} placeholder="Mentors"
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </div>
        <div>
          <label className="ui-label" htmlFor="pool-desc">Description</label>
          <input id="pool-desc" className="ui-input" maxLength={1000} value={form.description} placeholder="What people in this pool do"
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        </div>
        <button type="submit" className="ui-btn-primary" disabled={!form.name.trim() || create.isPending}>Create</button>
      </form>

      <label className="mb-3 flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
        Show archived pools
      </label>

      {isLoading ? (
        <div className="ui-card p-8 text-center text-sm text-slate-500">Loading…</div>
      ) : (
        <ul className="space-y-3">
          {(pools ?? []).map((pool) => (
            <li key={pool.id} className="ui-card overflow-hidden">
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" className="min-w-0 text-left" onClick={() => setOpen(open === pool.id ? null : pool.id)} aria-expanded={open === pool.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{pool.name}</span>
                    {pool.archived_at && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Archived</span>}
                  </div>
                  {pool.description && <div className="text-sm text-slate-500">{pool.description}</div>}
                  <div className="mt-1 text-sm tabular-nums text-slate-600">
                    {pool.active} active · {pool.candidates} candidate{pool.candidates === 1 ? '' : 's'}
                    {pool.left_count ? ` · ${pool.left_count} left` : ''}
                  </div>
                </button>
                <button type="button" className="ui-btn-secondary self-start sm:self-auto" onClick={() => toggleArchive(pool)}>
                  {pool.archived_at ? 'Restore' : 'Archive'}
                </button>
              </div>
              {open === pool.id && <Members poolId={pool.id} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

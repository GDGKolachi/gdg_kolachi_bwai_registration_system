import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDebounce } from '../../../../shared/hooks/useDebounce';
import { useAttendeeDirectory, useTalentPools } from '../attendees-repository';
import { POOL_STATE_STYLES, percent, shortDate } from '../attendees-labels';

const SORTS = [
  { value: 'recent', label: 'Recently active' },
  { value: 'attended', label: 'Most events attended' },
  { value: 'show_up', label: 'Best show-up rate' },
  { value: 'actions', label: 'Most actions' },
  { value: 'name', label: 'Name' },
];

/** Everyone who has ever registered, with their lifetime figures, to find people for pools and shortlists. */
export default function AttendeeDirectory() {
  const [search, setSearch] = useState('');
  const [poolId, setPoolId] = useState('');
  const [minAttended, setMinAttended] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const q = useDebounce(search, 300);

  const { data: pools } = useTalentPools();
  const { data, isLoading, isFetching } = useAttendeeDirectory({
    q: q || undefined,
    pool_id: poolId || undefined,
    min_attended: minAttended || undefined,
    sort,
    page,
    limit: 25,
  });

  const rows = data?.data ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 25));
  const resetPage = (fn) => (e) => { fn(e.target.value); setPage(1); };

  return (
    <div>
      <div className="admin-page-head">
        <h1>Attendees</h1>
        <p>Everyone who has registered, across all events. Open a profile to see their history event by event.</p>
      </div>

      <div className="ui-card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="ui-label" htmlFor="att-search">Search</label>
          <input id="att-search" className="ui-input" value={search} onChange={resetPage(setSearch)}
            placeholder="Name, email or organization" />
        </div>
        <div>
          <label className="ui-label" htmlFor="att-pool">Talent pool</label>
          <select id="att-pool" className="ui-input" value={poolId} onChange={resetPage(setPoolId)}>
            <option value="">Any</option>
            {(pools ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="ui-label" htmlFor="att-min">Attended at least</label>
          <select id="att-min" className="ui-input" value={minAttended} onChange={resetPage(setMinAttended)}>
            <option value="">Any</option>
            {[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n} event{n > 1 ? 's' : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="ui-label" htmlFor="att-sort">Sort by</label>
          <select id="att-sort" className="ui-input" value={sort} onChange={resetPage(setSort)}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <div className="ui-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-sm text-slate-500">
          <span>{isLoading ? 'Loading…' : `${total} ${total === 1 ? 'person' : 'people'}`}</span>
          {isFetching && !isLoading && <span>Updating…</span>}
        </div>
        <div className="ui-table-wrap overflow-x-auto">
          <table className="ui-table w-full text-sm">
            <thead>
              <tr>
                <th className="text-left">Person</th>
                <th className="text-right">Events</th>
                <th className="text-right">Attended</th>
                <th className="text-right" title="Attended ÷ seats held, past events only">Show-up</th>
                <th className="text-right">Actions</th>
                <th className="text-left">Pools</th>
                <th className="text-left">Last active</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="max-w-[16rem]">
                    <Link to={`/admin/attendees/${r.id}`} className="font-semibold text-slate-900 hover:text-gdg-blue">
                      {r.name}
                    </Link>
                    {r.has_password && (
                      <span className="ml-1.5 align-middle text-xs" title="Profile secured with a password" aria-label="Profile secured with a password">🔒</span>
                    )}
                    <div className="truncate text-xs text-slate-500">{r.university_org || r.email}</div>
                  </td>
                  <td className="text-right tabular-nums">{r.events_registered}</td>
                  <td className="text-right tabular-nums">{r.events_attended}</td>
                  <td className="text-right tabular-nums">
                    {percent(r.show_up_rate)}
                    {r.seated_past > 0 && <span className="text-xs text-slate-400"> /{r.seated_past}</span>}
                  </td>
                  <td className="text-right tabular-nums">{r.actions_completed}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {r.pools.map((p) => (
                        <span key={p.id} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${POOL_STATE_STYLES[p.state]}`}>
                          {p.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-slate-500">{shortDate(r.last_active_at)}</td>
                </tr>
              ))}
              {!isLoading && rows.length === 0 && (
                <tr><td colSpan={7} className="py-10 text-center text-slate-500">Nobody matches these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
            <button type="button" className="ui-btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <span className="text-slate-500">Page {page} of {pages}</span>
            <button type="button" className="ui-btn-secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        )}
      </div>
    </div>
  );
}

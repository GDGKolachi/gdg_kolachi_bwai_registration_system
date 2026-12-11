import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useCurrentUser } from '../../auth/use-current-user';
import { useMarkArrived, usePitchGuests, useReplaceGuests, useUndoArrival } from '../pitch-guests-api';

const errorText = (err, fallback) => {
  const m = err?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || fallback;
};

const digits = (s) => (s || '').replace(/\D/g, '');
const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function matches(guest, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const qDigits = digits(q);
  if (qDigits.length >= 4 && digits(guest.cnic).includes(qDigits)) return true;
  const hay = `${guest.name} ${guest.team || ''}`.toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

function GuestRow({ guest }) {
  const arrive = useMarkArrived();
  const undo = useUndoArrival();
  const [confirmUndo, setConfirmUndo] = useState(false);
  const arrived = !!guest.arrived_at;

  const onArrive = () =>
    arrive.mutate(guest.id, {
      onSuccess: (res) =>
        res.already
          ? toast(`${guest.name} was already marked at ${timeOf(res.guest.arrived_at)} by ${res.guest.arrived_by_name || 'someone'}`, { icon: '⚠️' })
          : toast.success(`${guest.name} marked as arrived`),
      onError: (err) => toast.error(errorText(err, 'Could not save. Try again.')),
    });

  const onUndo = () => {
    if (!confirmUndo) {
      setConfirmUndo(true);
      setTimeout(() => setConfirmUndo(false), 4000);
      return;
    }
    undo.mutate(guest.id, {
      onSuccess: () => toast.success(`Undid arrival for ${guest.name}`),
      onError: (err) => toast.error(errorText(err, 'Could not undo. Try again.')),
    });
    setConfirmUndo(false);
  };

  return (
    <li className={`flex flex-wrap items-center gap-3 px-4 py-3 ${arrived ? 'bg-emerald-50/60' : ''}`}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900">{guest.name}</p>
        <p className="mt-0.5 font-mono text-sm text-slate-600">{guest.cnic || <span className="font-sans italic text-amber-700">No CNIC on the list: check by name</span>}</p>
        {guest.note && <p className="mt-0.5 text-xs text-slate-500">{guest.note}</p>}
      </div>
      {arrived ? (
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-emerald-700">
            ✓ Arrived {timeOf(guest.arrived_at)}
            {guest.arrived_by_name ? ` · ${guest.arrived_by_name}` : ''}
          </span>
          <button
            type="button"
            onClick={onUndo}
            disabled={undo.isPending}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${confirmUndo ? 'bg-rose-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
          >
            {confirmUndo ? 'Tap again to undo' : 'Undo'}
          </button>
        </div>
      ) : (
        <button type="button" onClick={onArrive} disabled={arrive.isPending} className="ui-btn-primary min-w-[9rem] justify-center">
          {arrive.isPending ? 'Saving…' : 'Mark arrived'}
        </button>
      )}
    </li>
  );
}

function ReplaceList({ onDone }) {
  const [text, setText] = useState('');
  const replace = useReplaceGuests();
  const submit = (e) => {
    e.preventDefault();
    replace.mutate(text, {
      onSuccess: (res) => {
        toast.success(`List loaded: ${res.count} people`);
        setText('');
        onDone?.();
      },
      onError: (err) => toast.error(errorText(err, 'Could not load the list.')),
    });
  };
  return (
    <form onSubmit={submit} className="ui-card mb-5 p-4 sm:p-5">
      <h2 className="text-base font-bold text-slate-900">Load the list</h2>
      <p className="mt-1 text-sm text-slate-600">
        In the sheet, select the Name, CNIC and Team Name columns (header included or not), copy, and paste here.
        This replaces the whole list. It is refused once anyone has been marked as arrived.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        className="ui-input mt-3 w-full font-mono text-xs"
        placeholder={'Name\tCNIC\tTeam Name\nAyesha Khan\t42101-1234567-1\tTeam Alpha'}
      />
      <div className="mt-3 flex justify-end">
        <button type="submit" className="ui-btn-primary" disabled={!text.trim() || replace.isPending}>
          {replace.isPending ? 'Loading…' : 'Replace list'}
        </button>
      </div>
    </form>
  );
}

/**
 * DevFest 2026 entrance list for the buildathon teams shortlisted to pitch,
 * who are not in the DevFest registrations. Volunteers find a person by name,
 * CNIC or team and mark them as arrived; ticks are shared and refresh every 10 s.
 */
export default function PitchGuestsView() {
  const { can } = useCurrentUser();
  const isOrganizer = can('registrations.manage');
  const { data: guests, isLoading, error } = usePitchGuests();
  const [query, setQuery] = useState('');
  const [show, setShow] = useState('all');
  const [replacing, setReplacing] = useState(false);

  const arrivedCount = guests?.filter((g) => g.arrived_at).length ?? 0;

  const teams = useMemo(() => {
    const shown = (guests || []).filter(
      (g) => matches(g, query) && (show === 'all' || (show === 'waiting') === !g.arrived_at),
    );
    const byTeam = new Map();
    for (const g of shown) {
      const team = g.team || 'No team listed';
      if (!byTeam.has(team)) byTeam.set(team, []);
      byTeam.get(team).push(g);
    }
    return [...byTeam.entries()];
  }, [guests, query, show]);

  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (error) {
    return (
      <div className="ui-card border-rose-200/80 bg-rose-50/50 px-5 py-4 text-sm font-medium text-rose-800">
        {errorText(error, 'Could not load the list.')}
      </div>
    );
  }

  const empty = !guests?.length;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="admin-page-head">
        <h1>DevFest pitch teams</h1>
        <p>
          Buildathon teams invited to pitch at DevFest who are <strong>not</strong> in the registrations, so their QR
          passes won’t scan. Check their CNIC and mark them as arrived here.
        </p>
      </div>

      {isOrganizer && (empty || replacing) && <ReplaceList onDone={() => setReplacing(false)} />}

      {empty ? (
        !isOrganizer && (
          <div className="ui-card p-6 text-center text-sm text-slate-600">The list hasn’t been loaded yet. Ask an organizer.</div>
        )
      ) : (
        <>
          <div className="sticky top-0 z-10 -mx-1 mb-4 bg-inherit px-1 pb-2 pt-1">
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, CNIC or team"
              className="ui-input w-full text-base"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                {[['all', 'All'], ['waiting', 'Not arrived'], ['arrived', 'Arrived']].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setShow(key)}
                    className={`rounded-lg px-3 py-1.5 font-medium ${show === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="font-semibold text-slate-700">
                {arrivedCount} / {guests.length} arrived
              </span>
            </div>
          </div>

          {teams.length === 0 ? (
            <div className="ui-card p-6 text-center text-sm text-slate-600">
              Nobody matches. If they say they were shortlisted to pitch, call an organizer.
            </div>
          ) : (
            <div className="space-y-4">
              {teams.map(([team, members]) => (
                <section key={team} className="ui-card overflow-hidden">
                  <h2 className="flex items-center justify-between border-b border-slate-200/80 px-4 py-2.5 text-sm font-bold text-slate-800">
                    <span>{team}</span>
                    <span className="font-medium text-slate-500">
                      {members.filter((m) => m.arrived_at).length}/{members.length}
                    </span>
                  </h2>
                  <ul className="divide-y divide-slate-100">
                    {members.map((g) => (
                      <GuestRow key={g.id} guest={g} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {isOrganizer && !replacing && (
            <div className="mt-6 text-right">
              <button type="button" onClick={() => setReplacing(true)} className="text-xs font-medium text-slate-500 underline">
                Replace the list
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

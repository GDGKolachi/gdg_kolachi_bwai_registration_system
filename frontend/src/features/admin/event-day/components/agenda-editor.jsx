import { useState } from 'react';
import toast from 'react-hot-toast';
import { useAgenda, useSaveAgenda } from '../event-day-api';
import { AGENDA_KINDS, endTime, guessKind, parseAgendaText, toneOf } from '../../../../shared/utils/agenda';

const blank = () => ({ start: '09:00', minutes: 30, title: '', description: '', kind: 'session' });
const strip = ({ id, start, minutes, title, description, kind }) => ({ id, start, minutes: Number(minutes) || 0, title, description, kind });

/** Paste-or-type editor for an event's agenda. Saves the whole list at once. */
export default function AgendaEditor({ eventId }) {
  const { data, isLoading, dataUpdatedAt } = useAgenda(eventId);
  if (isLoading || !data) return <p className="text-sm text-slate-500">Loading agenda…</p>;
  // A fresh copy of the saved agenda after every load or save.
  return <AgendaForm key={dataUpdatedAt} eventId={eventId} data={data} />;
}

function AgendaForm({ eventId, data }) {
  const save = useSaveAgenda();
  const [rows, setRows] = useState(() => data.items.map((i) => ({ ...i, description: i.description ?? '' })));
  const [dirty, setDirty] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  const change = (i, patch) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const remove = (i) => { setRows((rs) => rs.filter((_, j) => j !== i)); setDirty(true); };
  const add = () => {
    const last = rows[rows.length - 1];
    setRows((rs) => [...rs, last ? { ...blank(), start: endTime(last.start, last.minutes) } : blank()]);
    setDirty(true);
  };

  const preview = parseAgendaText(pasted);
  const importPasted = () => {
    if (!preview.rows.length) return;
    setRows(preview.rows);
    setDirty(true);
    setPasting(false);
    setPasted('');
    toast.success(`${preview.rows.length} blocks imported. Check the kinds, then save.`);
  };

  const submit = async () => {
    try {
      await save.mutateAsync({ eventId, items: rows.map(strip) });
      toast.success('Agenda saved. Attendees see it on their My Event page.');
    } catch (err) {
      const m = err.response?.data?.message;
      toast.error(Array.isArray(m) ? m.join(', ') : m || 'Could not save the agenda');
    }
  };

  return (
    <section className="ui-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Agenda</h2>
          <p className="text-xs text-slate-500">Times are local to the event{data?.offset ? ` (UTC${data.offset})` : ''}. Use 0 minutes for a deadline or a moment.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="ui-btn-secondary !py-1.5 text-sm" onClick={() => setPasting((v) => !v)}>
            {pasting ? 'Close paste' : 'Paste a table'}
          </button>
          <button type="button" className="ui-btn-primary !py-1.5 text-sm" disabled={!dirty || save.isPending} onClick={submit}>
            {save.isPending ? 'Saving…' : dirty ? 'Save agenda' : 'Saved'}
          </button>
        </div>
      </div>

      {pasting && (
        <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <label className="text-sm font-medium text-slate-800" htmlFor="agenda-paste">
            Copy the agenda table from Google Docs or Sheets and paste it here
          </label>
          <p className="text-xs text-slate-500">Columns: time, minutes, block, what happens. The header row is skipped. This replaces the rows below.</p>
          <textarea id="agenda-paste" className="ui-input mt-2 h-36 font-mono text-xs" value={pasted} onChange={(e) => setPasted(e.target.value)}
            placeholder={'09:00\t30\tCheck-in and registration\tAttendees get badges…\n09:30\t10\tWelcome\tGoal of the day…'} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              {pasted ? `${preview.rows.length} blocks found${preview.skipped.length ? `, ${preview.skipped.length} lines skipped` : ''}` : ''}
            </span>
            <button type="button" className="ui-btn-primary !py-1.5 text-sm" disabled={!preview.rows.length} onClick={importPasted}>
              Use these {preview.rows.length || ''} blocks
            </button>
          </div>
        </div>
      )}

      <ol className="mt-4 space-y-2">
        {rows.map((r, i) => (
          <li key={r.id ?? `new-${i}`} className={`rounded-xl bg-white p-3 ring-1 ${toneOf(r.kind).ring}`}>
            <div className="flex flex-wrap items-center gap-2">
              <input type="time" aria-label="Start" className="ui-input !w-32 text-sm" value={r.start} onChange={(e) => change(i, { start: e.target.value })} />
              <label className="flex items-center gap-1 text-xs text-slate-500">
                <input type="number" min={0} max={1440} aria-label="Minutes" className="ui-input !w-20 text-sm" value={r.minutes}
                  onChange={(e) => change(i, { minutes: e.target.value })} />
                min
              </label>
              <select aria-label="Kind" className="ui-input !w-40 text-sm" value={r.kind} onChange={(e) => change(i, { kind: e.target.value })}>
                {AGENDA_KINDS.map((k) => <option key={k.value} value={k.value}>{k.icon} {k.label}</option>)}
              </select>
              <span className="text-xs text-slate-400">{r.start}{Number(r.minutes) ? `–${endTime(r.start, r.minutes)}` : ' (moment)'}</span>
              <button type="button" className="ml-auto text-xs font-semibold text-rose-700 hover:underline" onClick={() => remove(i)}>Remove</button>
            </div>
            <input aria-label="Title" className="ui-input mt-2 text-sm font-semibold" value={r.title} placeholder="Block title"
              onChange={(e) => change(i, { title: e.target.value })}
              onBlur={() => { if (r.kind === 'session' && r.title) change(i, { kind: guessKind(r.title) }); }} />
            <textarea aria-label="What happens" rows={2} className="ui-input mt-2 text-sm" value={r.description} placeholder="What happens (optional)"
              onChange={(e) => change(i, { description: e.target.value })} />
          </li>
        ))}
      </ol>
      {rows.length === 0 && <p className="mt-4 text-sm text-slate-500">No agenda yet. Paste a table or add blocks one by one.</p>}
      <button type="button" className="mt-3 text-sm font-semibold text-gdg-blue hover:underline" onClick={add}>+ Add a block</button>
    </section>
  );
}

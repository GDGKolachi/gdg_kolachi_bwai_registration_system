import { useEffect, useState } from 'react';
import { POOL_STATE_LABELS } from '../attendees-labels';

/** Next states offered from each current pool state (null = not in the pool). */
const NEXT = {
  none: ['candidate', 'active'],
  candidate: ['active', 'left'],
  active: ['candidate', 'left'],
  left: ['candidate', 'active'],
};

const VERB = {
  candidate: 'Recommend as candidate',
  active: 'Make active member',
  left: 'Remove from pool',
};

/** Changes one attendee's state in one pool. A reason is required and kept in the history. */
export default function PoolDecisionModal({ pool, attendeeName, busy, onSubmit, onClose, recommendOnly = false }) {
  // Mentors and others who can only recommend propose a candidate; organizers decide.
  const options = recommendOnly ? ['candidate'] : NEXT[pool.state ?? 'none'];
  const [state, setState] = useState(options[0]);
  const [reason, setReason] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose} role="presentation">
      <form
        className="ui-card w-full max-w-md rounded-b-none rounded-t-2xl p-6 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); onSubmit({ state, reason: reason.trim() }); }}
        role="dialog" aria-modal="true" aria-label={`${pool.name}: ${attendeeName}`}
      >
        <h2 className="text-lg font-bold tracking-tight text-slate-900">{pool.name}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {attendeeName} is {pool.state ? <strong>{POOL_STATE_LABELS[pool.state].toLowerCase()}</strong> : 'not in this pool'}.
        </p>

        <fieldset className="mt-5 space-y-2">
          <legend className="sr-only">Decision</legend>
          {options.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm text-slate-800">
              <input type="radio" name="pool-state" value={s} checked={state === s} onChange={() => setState(s)} />
              {VERB[s]}
            </label>
          ))}
        </fieldset>

        <label className="ui-label-sentence mt-5 block" htmlFor="pool-reason">Reason</label>
        <textarea id="pool-reason" className="ui-input min-h-20" required minLength={3} maxLength={1000}
          value={reason} onChange={(e) => setReason(e.target.value)} autoFocus
          placeholder="What makes this the right call? Other organizers will see it." />

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="ui-btn-secondary w-full sm:w-auto" onClick={onClose}>Cancel</button>
          <button type="submit" className={`${state === 'left' ? 'ui-btn-danger' : 'ui-btn-primary'} w-full sm:w-auto`}
            disabled={busy || reason.trim().length < 3}>
            {busy ? 'Saving…' : VERB[state]}
          </button>
        </div>
      </form>
    </div>
  );
}

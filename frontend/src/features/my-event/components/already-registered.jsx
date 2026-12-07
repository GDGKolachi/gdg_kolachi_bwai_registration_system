import { Link } from 'react-router-dom';
import { forgetToken } from '../my-event-api';
import { OUTCOME_TEXT, entryPath } from '../use-my-registrations';

/**
 * Shown instead of "Register" when the attendee whose My Event link was opened
 * on this device already has this event. "Not you?" clears that memory, for a
 * shared phone or laptop.
 */
export default function AlreadyRegistered({ entry, name, token }) {
  const first = (name || '').split(/\s+/)[0];
  const status = OUTCOME_TEXT[entry.outcome?.key];
  const notMe = () => {
    forgetToken();
    window.location.reload();
  };
  return (
    <div className="rounded-xl bg-emerald-50 px-4 py-4 text-center ring-1 ring-emerald-200/70">
      <p className="text-sm font-semibold text-emerald-900">
        {first ? `${first}, you're` : "You're"} registered for this event{status ? ` · ${status}` : ''}
      </p>
      <Link to={entryPath(token, entry)} className="ui-btn-primary mt-3 inline-block px-6 py-2.5 no-underline">
        {entry.pass ? 'Open my pass' : 'Open My Event'}
      </Link>
      {first && (
        <p className="mt-3 text-xs text-emerald-900/80">
          Not {first}?{' '}
          <button type="button" className="font-semibold underline" onClick={notMe}>Register someone else</button>
        </p>
      )}
    </div>
  );
}

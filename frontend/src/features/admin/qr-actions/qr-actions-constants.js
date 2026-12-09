// Mirrors backend/src/qr-actions/qr-actions.constants.ts — keep in sync.
import { ALL_ROLES, ROLE_LABELS } from '../auth/roles';

export const ACTION_TYPES = [
  { value: 'check_in', label: 'Check-in', hint: 'Marks the registration attended, like the QR scan page.' },
  { value: 'session', label: 'Session attendance', hint: 'A talk or workshop room.' },
  { value: 'booth', label: 'Booth stamp', hint: 'A partner or sponsor booth.' },
  { value: 'swag', label: 'Swag claim', hint: 'Needs check-in first by default.' },
  { value: 'meal', label: 'Meal', hint: 'Needs check-in first by default.' },
  { value: 'raffle', label: 'Raffle / game entry', hint: 'Often gated by booth stamps.' },
  { value: 'volunteer_shift', label: 'Volunteer shift', hint: 'Scan a volunteer at the start of a shift.' },
  { value: 'form', label: 'Form', hint: 'Attendees scan the station QR and fill a form: feedback, hackathon or project submissions.' },
  { value: 'custom', label: 'Custom', hint: 'Anything else.' },
];

export const typeLabel = (value) => ACTION_TYPES.find((t) => t.value === value)?.label ?? value;

export const STATE_STYLES = {
  draft: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  active: 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200/70',
  paused: 'bg-amber-50 text-amber-900 ring-1 ring-amber-200/70',
  archived: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
};

/** Buttons offered for each state, matching the backend transitions. */
export const STATE_ACTIONS = {
  draft: [{ to: 'active', label: 'Activate' }],
  active: [{ to: 'paused', label: 'Pause' }],
  paused: [{ to: 'active', label: 'Resume' }],
  archived: [{ to: 'paused', label: 'Restore' }],
};

export const REGISTRATION_STATUSES = ['pending', 'shortlisted', 'confirmed', 'attended', 'rejected'];

export const SCANNER_ROLE_OPTIONS = ALL_ROLES.map((value) => ({ value, label: ROLE_LABELS[value] }));

export function defaultRules(type) {
  return {
    allowed_statuses: ['shortlisted', 'confirmed', 'attended'],
    max_per_attendee: 1,
    capacity: null,
    window_start: null,
    window_end: null,
    scanner_roles: [...ALL_ROLES],
    // Fixed by type on the server: check-in unlocks every other action.
    require_checked_in: type !== 'check_in',
    prerequisites: [],
    // A form is always filled in by the attendee on their own phone.
    self_scan: type === 'form',
  };
}

export const RESULT_STYLES = {
  accepted: { box: 'bg-emerald-50 ring-emerald-300 text-emerald-950', label: 'Accepted' },
  duplicate: { box: 'bg-amber-50 ring-amber-300 text-amber-950', label: 'Already done' },
  rejected: { box: 'bg-rose-50 ring-rose-300 text-rose-950', label: 'Not allowed' },
};

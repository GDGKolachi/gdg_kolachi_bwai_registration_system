// Human wording for activity_log entries and profile states. Kinds mirror
// backend/src/activity/activity.constants.ts.

const STATUS = {
  pending: 'pending',
  shortlisted: 'shortlisted',
  confirmed: 'confirmed',
  attended: 'attended',
  rejected: 'rejected',
};

const SOURCE = {
  public_form: 'registration form',
  team_form: 'team registration',
  admin_panel: 'admin panel',
  qr_scan: 'QR scan',
  desk: 'check-in desk',
  hackathon_checkin: 'hackathon check-in',
  online_join: 'online join link',
  email_link: 'email link',
  credits_page: 'credits page',
  exception: 'exception approval',
  station_self_scan: 'attendee’s phone (station QR)',
  backfill: 'earlier records',
};

export const sourceLabel = (source) => SOURCE[source] ?? source;

/** One readable line for a timeline entry. */
export function describeActivity(entry) {
  const m = entry.metadata || {};
  switch (entry.kind) {
    case 'registration.created':
      return m.registration_mode === 'team'
        ? `Registered with team${m.team_name ? ` “${m.team_name}”` : ''}${m.is_captain ? ' as captain' : ''}`
        : m.via_exception
          ? 'Registered through an approved exception'
          : 'Registered';
    case 'registration.status_changed':
      return `Status ${STATUS[m.from] ?? m.from} → ${STATUS[m.to] ?? m.to}`;
    case 'registration.status_at_backfill':
      return `Status was ${STATUS[m.status] ?? m.status} (time not recorded)`;
    case 'registration.acknowledged':
      return entry.result === 'rejected' ? 'Tried to confirm their spot' : 'Confirmed their spot';
    case 'registration.acknowledgement_expired':
      return 'Spot released: did not confirm in time';
    case 'registration.deleted':
      return 'Registration removed';
    case 'registration.restored':
      return 'Registration restored';
    case 'checkin.checked_in':
      return entry.result === 'duplicate' ? 'Scanned again at check-in' : 'Checked in';
    case 'checkin.undone':
      return 'Check-in undone';
    case 'team.assigned':
      return `Joined team ${m.team_number ?? ''}${m.is_new_team ? ' (new team)' : ''}`.trim();
    case 'team.unassigned':
      return `Removed from team ${m.team_number ?? ''}`.trim();
    case 'team.moved':
      return m.how === 'swap' ? 'Swapped to another team' : 'Moved to another team';
    case 'assessment.submitted':
      return `Hiring assessment: ${m.score}/${m.max_score}`;
    case 'credits.redeemed':
      return m.via === 'volunteer' ? 'Cloud credits redeemed (confirmed by volunteer)' : 'Cloud credits redeemed';
    case 'credits.unconfirmed':
      return 'Credits redemption undone';
    case 'exception.submitted':
      return 'Asked for an exception to register';
    case 'exception.approved':
      return 'Exception approved';
    case 'exception.rejected':
      return 'Exception refused';
    case 'qr_action.scan': {
      const name = entry.action_name ?? m.action_name ?? 'Action';
      const isForm = (entry.action_type ?? m.action_type) === 'form';
      if (entry.result === 'accepted') return `${isForm ? `Submitted form “${name}”` : name}${m.points ? ` (+${m.points})` : ''}`;
      if (entry.result === 'duplicate') return `${name}: already done`;
      return `${name}: not allowed`;
    }
    case 'qr_action.voided':
      return `Scan voided${entry.reason ? `: ${entry.reason}` : ''}`;
    case 'qr_action.form_updated':
      return `Edited answers to “${entry.action_name ?? m.action_name ?? 'form'}”${m.revision ? ` (version ${m.revision})` : ''}`;
    default:
      return entry.kind;
  }
}

export const OUTCOME_STYLES = {
  attended: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
  upcoming: 'bg-sky-50 text-sky-900 ring-sky-200',
  applied: 'bg-slate-100 text-slate-700 ring-slate-200',
  no_show: 'bg-amber-50 text-amber-900 ring-amber-200',
  spot_released: 'bg-amber-50 text-amber-900 ring-amber-200',
  waitlisted: 'bg-slate-100 text-slate-600 ring-slate-200',
  not_selected: 'bg-rose-50 text-rose-900 ring-rose-200',
  removed: 'bg-slate-100 text-slate-500 ring-slate-200',
  no_registration: 'bg-slate-100 text-slate-500 ring-slate-200',
};

export const RESULT_DOT = {
  accepted: 'bg-emerald-500',
  duplicate: 'bg-amber-400',
  rejected: 'bg-rose-500',
  info: 'bg-slate-300',
};

export const POOL_STATE_STYLES = {
  candidate: 'bg-sky-50 text-sky-900 ring-1 ring-sky-200',
  active: 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200',
  left: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
};

export const POOL_STATE_LABELS = { candidate: 'Candidate', active: 'Active', left: 'Left' };

export const percent = (rate) => (rate == null ? '—' : `${Math.round(rate * 100)}%`);

export const shortDate = (value) =>
  value
    ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

export const timeOf = (value) =>
  new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

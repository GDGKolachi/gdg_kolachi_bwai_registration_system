import { ADMIN_ROLES } from '../common/enums/admin-role.enum';

/** What a scan means at the event. Fixed once an action has scans. */
export const QR_ACTION_TYPES = [
  'check_in',
  'session',
  'booth',
  'swag',
  'meal',
  'raffle',
  'volunteer_shift',
  /** Attendee scans the station QR and fills a form (feedback, submissions). */
  'form',
  'custom',
] as const;
export type QrActionType = (typeof QR_ACTION_TYPES)[number];

/** Draft: not scannable. Active: accepts scans. Paused: off for now. Archived: read-only, history kept. */
export const QR_ACTION_STATES = [
  'draft',
  'active',
  'paused',
  'archived',
] as const;
export type QrActionState = (typeof QR_ACTION_STATES)[number];

export const QR_ACTION_TRANSITIONS: Record<QrActionState, QrActionState[]> = {
  draft: ['active', 'archived'],
  active: ['paused', 'archived'],
  paused: ['active', 'archived'],
  archived: ['paused'],
};

export const REGISTRATION_STATUSES = [
  'pending',
  'shortlisted',
  'confirmed',
  'attended',
  'rejected',
] as const;

export interface QrActionPrerequisite {
  action_id: string;
  min_count: number;
}

export interface QrActionRules {
  /** Registration statuses that may be scanned. */
  allowed_statuses: string[];
  /** Accepted scans per registration; 0 means no limit. */
  max_per_attendee: number;
  /** Accepted scans in total; null means no limit. */
  capacity: number | null;
  /** ISO timestamps; null means open on that side. */
  window_start: string | null;
  window_end: string | null;
  /** Admin roles allowed to scan this action. */
  scanner_roles: string[];
  /**
   * The registration must already be checked in. Fixed by type (true except
   * for check-in itself, which is what unlocks the other actions), except on
   * forms, where organizers choose: off allows pre-event or remote forms.
   */
  require_checked_in: boolean;
  /** Other actions of the same event that must have been completed first. */
  prerequisites: QrActionPrerequisite[];
  /**
   * Attendees may record it themselves by scanning the action's station QR
   * from the My Event page. Off by default; never allowed for check-in.
   * Missing on actions created before it existed, which reads as false.
   */
  self_scan?: boolean;
}

export const MAX_PREREQUISITES = 5;
export const MAX_PER_ATTENDEE_LIMIT = 1000;

export function defaultRules(type: QrActionType): QrActionRules {
  return {
    allowed_statuses: ['shortlisted', 'confirmed', 'attended'],
    max_per_attendee: 1,
    capacity: null,
    window_start: null,
    window_end: null,
    scanner_roles: [...ADMIN_ROLES],
    require_checked_in: type !== 'check_in',
    prerequisites: [],
    // A form is filled in by the attendee on their own phone.
    self_scan: type === 'form',
  };
}

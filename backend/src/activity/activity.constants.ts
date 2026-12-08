/**
 * Vocabulary for `activity_log`. Kinds are dotted `<area>.<what happened>`;
 * add new ones here rather than inlining strings at call sites, so the
 * attendee profile can rely on a closed set.
 */
export const ACTIVITY_KIND = {
  REGISTRATION_CREATED: 'registration.created',
  REGISTRATION_STATUS_CHANGED: 'registration.status_changed',
  /** Backfill only: the status a registration had when the log was introduced (time unknown). */
  REGISTRATION_STATUS_AT_BACKFILL: 'registration.status_at_backfill',
  REGISTRATION_ACKNOWLEDGED: 'registration.acknowledged',
  REGISTRATION_ACKNOWLEDGEMENT_EXPIRED: 'registration.acknowledgement_expired',
  REGISTRATION_DELETED: 'registration.deleted',
  REGISTRATION_RESTORED: 'registration.restored',
  CHECKIN_CHECKED_IN: 'checkin.checked_in',
  CHECKIN_UNDONE: 'checkin.undone',
  TEAM_ASSIGNED: 'team.assigned',
  TEAM_UNASSIGNED: 'team.unassigned',
  TEAM_MOVED: 'team.moved',
  ASSESSMENT_SUBMITTED: 'assessment.submitted',
  CREDITS_REDEEMED: 'credits.redeemed',
  CREDITS_UNCONFIRMED: 'credits.unconfirmed',
  EXCEPTION_SUBMITTED: 'exception.submitted',
  EXCEPTION_APPROVED: 'exception.approved',
  EXCEPTION_REJECTED: 'exception.rejected',
  /** A scan against a configured QR action; result says whether it counted. */
  QR_ACTION_SCAN: 'qr_action.scan',
  /** Cancels an accepted scan (reverses_id points at it). */
  QR_ACTION_VOIDED: 'qr_action.voided',
  /** An attendee changed their answers to a form action (result info). */
  QR_ACTION_FORM_UPDATED: 'qr_action.form_updated',
} as const;
export type ActivityKind = (typeof ACTIVITY_KIND)[keyof typeof ACTIVITY_KIND];

/** accepted: it happened. rejected: it was attempted and refused. duplicate: already done. info: a note, not an action. */
export const ACTIVITY_RESULTS = [
  'accepted',
  'rejected',
  'duplicate',
  'info',
] as const;
export type ActivityResult = (typeof ACTIVITY_RESULTS)[number];

export const ACTOR_TYPES = ['attendee', 'admin', 'system'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/** Where the action came from. */
export const ACTIVITY_SOURCE = {
  PUBLIC_FORM: 'public_form',
  TEAM_FORM: 'team_form',
  ADMIN_PANEL: 'admin_panel',
  QR_SCAN: 'qr_scan',
  DESK: 'desk',
  HACKATHON_CHECKIN: 'hackathon_checkin',
  ONLINE_JOIN: 'online_join',
  EMAIL_LINK: 'email_link',
  CREDITS_PAGE: 'credits_page',
  EXCEPTION: 'exception',
  /** Attendee scanned a booth's station QR from My Event. */
  STATION_SELF_SCAN: 'station_self_scan',
  BACKFILL: 'backfill',
} as const;
export type ActivitySource =
  (typeof ACTIVITY_SOURCE)[keyof typeof ACTIVITY_SOURCE];

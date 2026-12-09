export enum AdminRole {
  /** Everything, including managing admin users. */
  SUPER_ADMIN = 'super_admin',
  /** Everything except managing admin users. */
  ORGANIZER = 'organizer',
  /** Event-day check-in only — no attendee PII export, no edits. */
  VOLUNTEER = 'volunteer',
  /** Check-in plus attendee profiles: notes and talent-pool recommendations. */
  MENTOR = 'mentor',
  /**
   * An outside hiring partner: only the candidates sheet (people who agreed
   * to share their hiring answers), only for the events the account is
   * limited to, and only until its access ends.
   */
  HIRING_PARTNER = 'hiring_partner',
}

export const ADMIN_ROLES = Object.values(AdminRole);

export const ADMIN_ROLE_LABELS: Record<string, string> = {
  [AdminRole.SUPER_ADMIN]: 'Super Admin',
  [AdminRole.ORGANIZER]: 'Organizer',
  [AdminRole.VOLUNTEER]: 'Volunteer',
  [AdminRole.MENTOR]: 'Mentor',
  [AdminRole.HIRING_PARTNER]: 'Hiring partner',
};

/**
 * Roles allowed to reach the day-of check-in surfaces. Route access now goes
 * by permissions (`common/permissions.ts`); these lists remain for defaults
 * such as which roles may scan a new QR action.
 */
export const CHECKIN_ROLES = [
  AdminRole.SUPER_ADMIN,
  AdminRole.ORGANIZER,
  AdminRole.VOLUNTEER,
  AdminRole.MENTOR,
];

/** Roles allowed to manage events, registrations and attendee data. */
export const ORGANIZER_ROLES = [AdminRole.SUPER_ADMIN, AdminRole.ORGANIZER];

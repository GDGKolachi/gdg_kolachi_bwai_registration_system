import { AdminRole } from './enums/admin-role.enum';

/**
 * What an admin account may do. Roles are presets of these; a super admin can
 * also tick them one by one for an account. Mirrored on the frontend in
 * `features/admin/auth/permissions.js` (keep in sync).
 */
export const PERMISSIONS = [
  'dashboard.view',
  'events.manage',
  'registrations.view',
  'registrations.manage',
  'registrations.export',
  'communications.send',
  'checkin.scan',
  'qr_actions.manage',
  'attendees.view',
  'attendees.notes',
  'talent_pools.recommend',
  'talent_pools.manage',
  'teams.manage',
  'credits.manage',
  'hiring.view',
  'users.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Having the key also grants what it needs to be usable. */
const IMPLIES: Partial<Record<Permission, Permission[]>> = {
  'registrations.manage': ['registrations.view'],
  'registrations.export': ['registrations.view'],
  'attendees.notes': ['attendees.view'],
  'talent_pools.recommend': ['attendees.view'],
  'talent_pools.manage': ['talent_pools.recommend', 'attendees.view'],
  'qr_actions.manage': ['checkin.scan'],
};

const ALL = [...PERMISSIONS];

/** What each role gets when its permissions are not customised. */
export const ROLE_PRESETS: Record<AdminRole, Permission[]> = {
  [AdminRole.SUPER_ADMIN]: ALL,
  [AdminRole.ORGANIZER]: ALL.filter((p) => p !== 'users.manage'),
  [AdminRole.MENTOR]: [
    'checkin.scan',
    'attendees.view',
    'attendees.notes',
    'talent_pools.recommend',
  ],
  [AdminRole.VOLUNTEER]: ['checkin.scan'],
  // Nothing but the candidates sheet, for the events the account is limited to.
  [AdminRole.HIRING_PARTNER]: ['hiring.view'],
};

/** Adds implied keys, drops unknown ones, keeps catalogue order. */
export function withImplied(perms: readonly string[]): Permission[] {
  const out = new Set<Permission>();
  const add = (p: Permission) => {
    if (out.has(p)) return;
    out.add(p);
    (IMPLIES[p] ?? []).forEach(add);
  };
  perms
    .filter((p): p is Permission =>
      (PERMISSIONS as readonly string[]).includes(p),
    )
    .forEach(add);
  return PERMISSIONS.filter((p) => out.has(p));
}

/**
 * The permissions an account actually has. Super admins always have all of
 * them, so nobody can lock the panel by editing themselves. `custom` null
 * means "the role's preset".
 */
export function effectivePermissions(
  role: string,
  custom: readonly string[] | null | undefined,
): Permission[] {
  if (role === AdminRole.SUPER_ADMIN) return ALL;
  if (custom) return withImplied(custom);
  return withImplied(ROLE_PRESETS[role as AdminRole] ?? []);
}

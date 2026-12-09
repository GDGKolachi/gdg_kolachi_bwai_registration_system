// What an admin account may do. Mirrors backend/src/common/permissions.ts
// (keep in sync). The backend is the real enforcement; this decides what the
// panel shows.
import { ROLES } from './roles';

export const PERMISSION_GROUPS = [
  {
    label: 'Overview',
    items: [{ key: 'dashboard.view', label: 'Dashboard', description: 'Registration and attendance numbers.' }],
  },
  {
    label: 'Events',
    items: [
      { key: 'events.manage', label: 'Manage events', description: 'Create and edit events, event types, agenda and announcements.' },
    ],
  },
  {
    label: 'Registrations',
    items: [
      { key: 'registrations.view', label: 'View registrations', description: 'Lists, contact details and hiring answers.' },
      { key: 'registrations.manage', label: 'Manage registrations', description: 'Change statuses, import, remove and restore, review exceptions.' },
      { key: 'registrations.export', label: 'Export registrations', description: 'Download CSV files with personal data.' },
      { key: 'communications.send', label: 'Send emails', description: 'Reminders, WhatsApp invites, rejections and email templates.' },
    ],
  },
  {
    label: 'Event day',
    items: [
      { key: 'checkin.scan', label: 'Check-in and scanning', description: 'Check people in and scan QR actions such as booths and swag.' },
      { key: 'qr_actions.manage', label: 'Manage QR actions', description: 'Create, pause and change actions; void scans.' },
    ],
  },
  {
    label: 'Attendees and talent',
    items: [
      { key: 'attendees.view', label: 'Attendee profiles', description: 'Directory and full history per attendee.' },
      { key: 'attendees.notes', label: 'Write notes', description: 'Add notes to profiles. Only organizers read them.' },
      { key: 'talent_pools.recommend', label: 'Recommend to talent pools', description: 'Propose someone as a candidate, with a reason.' },
      { key: 'talent_pools.manage', label: 'Manage talent pools', description: 'Make candidates active, remove them, create pools.' },
    ],
  },
  {
    label: 'Teams and credits',
    items: [
      { key: 'teams.manage', label: 'Hackathon teams', description: 'Form, move and lock teams; payments.' },
      { key: 'credits.manage', label: 'Manage cloud credits', description: 'Bulk send and undo confirmations.' },
    ],
  },
  {
    label: 'Hiring',
    items: [
      { key: 'hiring.view', label: 'Hiring candidates', description: 'The candidates sheet: answers from people who agreed to share them, without contact details.' },
    ],
  },
  {
    label: 'Admin',
    items: [{ key: 'users.manage', label: 'Admin accounts', description: 'Create accounts and set their access.' }],
  },
];

export const PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));
export const PERMISSION_LABELS = Object.fromEntries(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label])));

const IMPLIES = {
  'registrations.manage': ['registrations.view'],
  'registrations.export': ['registrations.view'],
  'attendees.notes': ['attendees.view'],
  'talent_pools.recommend': ['attendees.view'],
  'talent_pools.manage': ['talent_pools.recommend', 'attendees.view'],
  'qr_actions.manage': ['checkin.scan'],
};

export const ROLE_PRESETS = {
  [ROLES.SUPER_ADMIN]: PERMISSIONS,
  [ROLES.ORGANIZER]: PERMISSIONS.filter((p) => p !== 'users.manage'),
  [ROLES.MENTOR]: ['checkin.scan', 'attendees.view', 'attendees.notes', 'talent_pools.recommend'],
  [ROLES.VOLUNTEER]: ['checkin.scan'],
  [ROLES.HIRING_PARTNER]: ['hiring.view'],
};

/** Adds what each permission needs, in catalogue order. */
export function withImplied(perms) {
  const out = new Set();
  const add = (p) => {
    if (out.has(p) || !PERMISSIONS.includes(p)) return;
    out.add(p);
    (IMPLIES[p] ?? []).forEach(add);
  };
  (perms ?? []).forEach(add);
  return PERMISSIONS.filter((p) => out.has(p));
}

/** Permissions that a permission forces on, for greying out ticked boxes. */
export function requiredBy(perms) {
  const forced = new Set();
  for (const p of perms ?? []) withImplied([p]).filter((x) => x !== p).forEach((x) => forced.add(x));
  return forced;
}

export function presetFor(role) {
  return withImplied(ROLE_PRESETS[role] ?? []);
}

/** Sessions stored before permissions existed only know their role. */
export function permissionsOf(user) {
  if (!user) return [];
  if (user.role === ROLES.SUPER_ADMIN) return PERMISSIONS;
  return Array.isArray(user.permissions) ? user.permissions : presetFor(user.role);
}

// Landing pages in order of preference; the first the account can open wins.
const HOMES = [
  ['dashboard.view', '/admin'],
  ['checkin.scan', '/admin/checkin'],
  ['attendees.view', '/admin/attendees'],
  ['registrations.view', '/admin/registrations'],
  ['events.manage', '/admin/events'],
  ['users.manage', '/admin/users'],
  // Last, so it is only the landing page for an account with nothing else.
  ['hiring.view', '/admin/hiring'],
];

export function homePathFor(user) {
  const mine = permissionsOf(user);
  return HOMES.find(([p]) => mine.includes(p))?.[1] ?? '/admin/no-access';
}

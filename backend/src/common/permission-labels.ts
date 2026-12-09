import { Permission } from './permissions';

/** Short names for error messages and the users page. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  'dashboard.view': 'Dashboard',
  'events.manage': 'Manage events',
  'registrations.view': 'View registrations',
  'registrations.manage': 'Manage registrations',
  'registrations.export': 'Export registrations',
  'communications.send': 'Send emails',
  'checkin.scan': 'Check-in and scanning',
  'qr_actions.manage': 'Manage QR actions',
  'attendees.view': 'Attendee profiles',
  'attendees.notes': 'Write notes',
  'talent_pools.recommend': 'Recommend to talent pools',
  'talent_pools.manage': 'Manage talent pools',
  'teams.manage': 'Hackathon teams',
  'credits.manage': 'Manage cloud credits',
  'hiring.view': 'Hiring candidates',
  'users.manage': 'Admin accounts',
};

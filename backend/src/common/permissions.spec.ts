import { AdminRole } from './enums/admin-role.enum';
import {
  PERMISSIONS,
  ROLE_PRESETS,
  effectivePermissions,
  withImplied,
} from './permissions';
import { canWorkOnEvent } from '../access/access.util';

describe('effectivePermissions', () => {
  it('gives super admins everything, whatever is stored', () => {
    expect(
      effectivePermissions(AdminRole.SUPER_ADMIN, ['checkin.scan']),
    ).toEqual([...PERMISSIONS]);
  });

  it('uses the role preset when nothing is customised', () => {
    expect(effectivePermissions(AdminRole.VOLUNTEER, null)).toEqual([
      'checkin.scan',
    ]);
    expect(effectivePermissions(AdminRole.ORGANIZER, null)).not.toContain(
      'users.manage',
    );
    expect(effectivePermissions(AdminRole.MENTOR, null)).toEqual(
      expect.arrayContaining([
        'attendees.notes',
        'talent_pools.recommend',
        'attendees.view',
      ]),
    );
  });

  it('uses custom permissions, adding what they need and dropping unknown keys', () => {
    expect(
      effectivePermissions(AdminRole.VOLUNTEER, [
        'registrations.export',
        'nope',
      ]),
    ).toEqual(['registrations.view', 'registrations.export']);
  });

  it('gives an unknown role nothing', () => {
    expect(effectivePermissions('ghost', null)).toEqual([]);
  });
});

describe('withImplied', () => {
  it('follows chains of implied permissions', () => {
    expect(withImplied(['talent_pools.manage'])).toEqual([
      'attendees.view',
      'talent_pools.recommend',
      'talent_pools.manage',
    ]);
  });

  it('keeps every preset closed under implication', () => {
    for (const perms of Object.values(ROLE_PRESETS)) {
      expect(withImplied(perms)).toEqual(withImplied(withImplied(perms)));
    }
  });
});

describe('canWorkOnEvent', () => {
  it('allows every event without a scope, and only listed ones with it', () => {
    expect(canWorkOnEvent({ event_ids: null }, 'a')).toBe(true);
    expect(canWorkOnEvent({ event_ids: [] }, 'a')).toBe(true);
    expect(canWorkOnEvent({ event_ids: ['a'] }, 'a')).toBe(true);
    expect(canWorkOnEvent({ event_ids: ['a'] }, 'b')).toBe(false);
    expect(canWorkOnEvent({ event_ids: ['a'] }, null)).toBe(false);
  });
});

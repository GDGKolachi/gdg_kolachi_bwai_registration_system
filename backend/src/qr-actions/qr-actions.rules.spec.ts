/* eslint-disable @typescript-eslint/no-unsafe-argument -- invalid rule inputs are passed as any on purpose */
import {
  ScanContext,
  evaluateScan,
  normalizeRules,
  parsePass,
} from './qr-actions.rules';
import { QrActionRules, defaultRules } from './qr-actions.constants';

const EVENT = '11111111-1111-4111-8111-111111111111';
const OTHER_EVENT = '22222222-2222-4222-8222-222222222222';
const REG = '33333333-3333-4333-8333-333333333333';
const PREREQ = '44444444-4444-4444-8444-444444444444';
const SELF = '55555555-5555-4555-8555-555555555555';

describe('normalizeRules', () => {
  it('fills defaults for an empty rule set', () => {
    expect(normalizeRules('booth', undefined)).toEqual(defaultRules('booth'));
    expect(normalizeRules('swag', {}).require_checked_in).toBe(true);
    expect(normalizeRules('session', {}).require_checked_in).toBe(true);
    expect(normalizeRules('check_in', {}).require_checked_in).toBe(false);
  });

  it('lets forms choose whether check-in comes first (default yes)', () => {
    expect(normalizeRules('form', {}).require_checked_in).toBe(true);
    expect(
      normalizeRules('form', { require_checked_in: false }).require_checked_in,
    ).toBe(false);
  });

  it('always lets attendees fill a form themselves', () => {
    expect(normalizeRules('form', undefined).self_scan).toBe(true);
    expect(normalizeRules('form', { self_scan: false }).self_scan).toBe(true);
    expect(normalizeRules('booth', undefined).self_scan).toBe(false);
  });

  it('keeps valid values and normalises dates to ISO', () => {
    const r = normalizeRules('raffle', {
      allowed_statuses: ['attended', 'attended'],
      max_per_attendee: 3,
      capacity: '50',
      window_start: '2026-12-12T09:00:00+05:00',
      window_end: '2026-12-12T17:00:00+05:00',
      scanner_roles: ['volunteer'],
      prerequisites: [{ action_id: PREREQ, min_count: 4 }],
    });
    expect(r).toMatchObject({
      allowed_statuses: ['attended'],
      max_per_attendee: 3,
      capacity: 50,
      window_start: '2026-12-12T04:00:00.000Z',
      window_end: '2026-12-12T12:00:00.000Z',
      scanner_roles: ['volunteer'],
      prerequisites: [{ action_id: PREREQ, min_count: 4 }],
    });
  });

  it.each([
    [{ allowed_statuses: [] }, 'allowed_statuses must be a non-empty list'],
    [{ allowed_statuses: ['vip'] }, 'unknown values: vip'],
    [{ scanner_roles: ['janitor'] }, 'unknown values: janitor'],
    [{ max_per_attendee: -1 }, 'max_per_attendee must be a whole number'],
    [{ max_per_attendee: 1.5 }, 'max_per_attendee must be a whole number'],
    [{ capacity: 0 }, 'capacity must be a whole number'],
    [{ window_start: 'soon' }, 'window_start must be a date'],
    [
      {
        window_start: '2026-12-12T10:00:00Z',
        window_end: '2026-12-12T09:00:00Z',
      },
      'window_end must be after window_start',
    ],
    [
      { prerequisites: [{ action_id: 'x' }] },
      'Each prerequisite needs an action_id',
    ],
    [
      { prerequisites: [{ action_id: PREREQ }, { action_id: PREREQ }] },
      'may appear once',
    ],
  ])('rejects %j', (input, message) => {
    expect(() => normalizeRules('booth', input as any)).toThrow(message);
  });

  it('stops an action requiring itself', () => {
    expect(() =>
      normalizeRules('booth', { prerequisites: [{ action_id: SELF }] }, SELF),
    ).toThrow('cannot require itself');
  });

  it('fixes the check-in requirement by type, whatever the form sends', () => {
    expect(
      normalizeRules('booth', { require_checked_in: false }).require_checked_in,
    ).toBe(true);
    expect(
      normalizeRules('check_in', { require_checked_in: true })
        .require_checked_in,
    ).toBe(false);
  });
});

describe('parsePass', () => {
  it('reads the current ticket JSON and a bare id', () => {
    expect(parsePass(JSON.stringify({ registrationId: REG, name: 'X' }))).toBe(
      REG,
    );
    expect(parsePass(`  ${REG.toUpperCase()} `)).toBe(REG);
  });

  it.each([
    '',
    'hello',
    '{"registrationId":"nope"}',
    '{"id":"x"}',
    '[]',
    'null',
  ])('returns null for %j', (input) => {
    expect(parsePass(input)).toBeNull();
  });
});

describe('evaluateScan', () => {
  const rules = (over: Partial<QrActionRules> = {}): QrActionRules => ({
    ...defaultRules('booth'),
    ...over,
  });
  const ctx = (over: Partial<ScanContext> = {}): ScanContext => ({
    action: { event_id: EVENT, type: 'booth', state: 'active', rules: rules() },
    registration: {
      event_id: EVENT,
      status: 'confirmed',
      checked_in: true,
      deleted: false,
    },
    scannerRole: 'volunteer',
    now: new Date('2026-12-12T06:00:00Z'),
    acceptedForRegistration: 0,
    acceptedTotal: 0,
    prerequisiteCounts: {},
    ...over,
  });
  const withRules = (over: Partial<QrActionRules>) =>
    ctx({
      action: {
        event_id: EVENT,
        type: 'booth',
        state: 'active',
        rules: rules(over),
      },
    });

  it('accepts a valid scan', () => {
    expect(evaluateScan(ctx())).toEqual({ result: 'accepted', reason: null });
  });

  it.each<[string, Partial<ScanContext>, string]>([
    [
      'deleted',
      {
        registration: {
          event_id: EVENT,
          status: 'confirmed',
          checked_in: true,
          deleted: true,
        },
      },
      'Registration was deleted',
    ],
    [
      'other event',
      {
        registration: {
          event_id: OTHER_EVENT,
          status: 'confirmed',
          checked_in: true,
          deleted: false,
        },
      },
      'different event',
    ],
    [
      'paused',
      {
        action: {
          event_id: EVENT,
          type: 'booth',
          state: 'paused',
          rules: rules(),
        },
      },
      'paused for now',
    ],
    [
      'draft',
      {
        action: {
          event_id: EVENT,
          type: 'booth',
          state: 'draft',
          rules: rules(),
        },
      },
      'has not opened yet',
    ],
    [
      'status',
      {
        registration: {
          event_id: EVENT,
          status: 'rejected',
          checked_in: false,
          deleted: false,
        },
      },
      'Registration is rejected',
    ],
  ])('rejects: %s', (_label, over, reason) => {
    const d = evaluateScan(ctx(over));
    expect(d.result).toBe('rejected');
    expect(d.reason).toContain(reason);
  });

  it('enforces the time window', () => {
    expect(
      evaluateScan(withRules({ window_start: '2026-12-12T07:00:00Z' })).reason,
    ).toBe('Action has not opened yet');
    expect(
      evaluateScan(withRules({ window_end: '2026-12-12T05:00:00Z' })).reason,
    ).toBe('Action has closed');
  });

  it('enforces scanner roles, and check-in before anything else', () => {
    expect(
      evaluateScan(withRules({ scanner_roles: ['organizer'] })).reason,
    ).toBe('Your role cannot scan this action');
    const notIn = ctx({
      action: {
        event_id: EVENT,
        type: 'booth' as const,
        state: 'active',
        // Even an action saved before the rule became fixed.
        rules: rules({ require_checked_in: false }),
      },
      registration: {
        event_id: EVENT,
        status: 'confirmed',
        checked_in: false,
        deleted: false,
      },
    });
    expect(evaluateScan(notIn).reason).toBe(
      'Not checked in yet. Check in at the entrance first',
    );
    // The check-in action itself is what checks people in.
    expect(
      evaluateScan({
        ...notIn,
        action: { ...notIn.action, type: 'check_in' },
      }).result,
    ).toBe('accepted');
  });

  it('lets a form waive check-in, and only a form', () => {
    const form = (require_checked_in: boolean) =>
      ctx({
        action: {
          event_id: EVENT,
          type: 'form' as const,
          state: 'active',
          rules: rules({ require_checked_in, self_scan: true }),
        },
        registration: {
          event_id: EVENT,
          status: 'confirmed',
          checked_in: false,
          deleted: false,
        },
        scannerRole: 'attendee',
      });
    expect(evaluateScan(form(true)).reason).toBe(
      'Not checked in yet. Check in at the entrance first',
    );
    expect(evaluateScan(form(false)).result).toBe('accepted');
    // Status rules still apply without check-in.
    const pending = form(false);
    expect(
      evaluateScan({
        ...pending,
        registration: { ...pending.registration, status: 'pending' },
      }).reason,
    ).toBe('Registration is pending');
  });

  it('needs prerequisites completed the required number of times', () => {
    const base = {
      action: {
        event_id: EVENT,
        type: 'booth' as const,
        state: 'active' as const,
        rules: rules({ prerequisites: [{ action_id: PREREQ, min_count: 4 }] }),
      },
      prerequisiteNames: { [PREREQ]: 'Partner booth stamp' },
    };
    expect(
      evaluateScan(ctx({ ...base, prerequisiteCounts: { [PREREQ]: 3 } }))
        .reason,
    ).toBe('Needs Partner booth stamp 4× first (has 3)');
    expect(
      evaluateScan(ctx({ ...base, prerequisiteCounts: { [PREREQ]: 4 } }))
        .result,
    ).toBe('accepted');
  });

  it('marks repeats as duplicates, and 0 means unlimited', () => {
    expect(evaluateScan(ctx({ acceptedForRegistration: 1 }))).toEqual({
      result: 'duplicate',
      reason: 'Already done',
    });
    expect(
      evaluateScan(
        ctx({
          action: {
            event_id: EVENT,
            type: 'booth' as const,
            state: 'active',
            rules: rules({ max_per_attendee: 3 }),
          },
          acceptedForRegistration: 3,
        }),
      ).reason,
    ).toBe('Limit of 3 reached');
    expect(
      evaluateScan(
        ctx({
          action: {
            event_id: EVENT,
            type: 'booth' as const,
            state: 'active',
            rules: rules({ max_per_attendee: 0 }),
          },
          acceptedForRegistration: 99,
        }),
      ).result,
    ).toBe('accepted');
  });

  it('stops at capacity, after the per-person check', () => {
    const full = {
      action: {
        event_id: EVENT,
        type: 'booth' as const,
        state: 'active' as const,
        rules: rules({ capacity: 10 }),
      },
      acceptedTotal: 10,
    };
    expect(evaluateScan(ctx(full)).reason).toBe('Capacity reached');
    // Someone who already has it hears "Already done", not "full".
    expect(
      evaluateScan(ctx({ ...full, acceptedForRegistration: 1 })).result,
    ).toBe('duplicate');
  });

  it('lets attendees self-scan only where the action allows it', () => {
    expect(evaluateScan(ctx({ scannerRole: 'attendee' })).reason).toBe(
      'Self-scan is off for this activity',
    );
    expect(
      evaluateScan({
        ...withRules({ self_scan: true }),
        scannerRole: 'attendee',
      }).result,
    ).toBe('accepted');
    // Staff roles are unaffected by self_scan.
    expect(evaluateScan(withRules({ self_scan: true })).result).toBe(
      'accepted',
    );
  });
});

describe('normalizeRules: self_scan', () => {
  it('defaults off, keeps it on, and refuses it for check-in', () => {
    expect(normalizeRules('booth', {}).self_scan).toBe(false);
    expect(normalizeRules('booth', { self_scan: true }).self_scan).toBe(true);
    expect(() => normalizeRules('check_in', { self_scan: true })).toThrow(
      'Check-in cannot be self-scanned',
    );
  });
});

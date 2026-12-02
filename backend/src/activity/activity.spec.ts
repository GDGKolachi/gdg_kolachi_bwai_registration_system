/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- invalid inputs and the private logger are reached through any on purpose */
import { DataSource } from 'typeorm';
import { ActivityService } from './activity.service';
import { insertForAttendee, insertForRegistrations } from './activity.util';
import { ACTIVITY_KIND, ACTIVITY_SOURCE } from './activity.constants';

const AT = new Date('2026-11-14T09:12:00Z');

describe('activity SQL builders', () => {
  it('builds an insert for a known attendee with defaults filled in', () => {
    const { sql, params } = insertForAttendee({
      attendeeId: 'att-1',
      kind: ACTIVITY_KIND.EXCEPTION_SUBMITTED,
      actorType: 'attendee',
      source: ACTIVITY_SOURCE.PUBLIC_FORM,
      occurredAt: AT,
    });
    expect(sql).toContain('INSERT INTO activity_log');
    expect(params).toEqual([
      'att-1',
      null, // event
      null, // registration
      'exception.submitted',
      'accepted',
      null, // reason
      'attendee',
      null, // actor id
      'public_form',
      '{}',
      AT,
      null, // action
      null, // action version
      null, // reverses
      null, // dedupe key
    ]);
  });

  it('carries result, reason, actor and metadata through', () => {
    const { params } = insertForAttendee({
      attendeeId: 'att-1',
      eventId: 'ev-1',
      registrationId: 'reg-1',
      kind: ACTIVITY_KIND.CHECKIN_CHECKED_IN,
      result: 'duplicate',
      reason: 'already checked in',
      actorType: 'admin',
      actorId: 'admin-1',
      source: ACTIVITY_SOURCE.QR_SCAN,
      metadata: { status_before: 'attended' },
      occurredAt: AT,
    });
    expect(params.slice(0, 10)).toEqual([
      'att-1',
      'ev-1',
      'reg-1',
      'checkin.checked_in',
      'duplicate',
      'already checked in',
      'admin',
      'admin-1',
      'qr_scan',
      '{"status_before":"attended"}',
    ]);
  });

  it('resolves attendee and event from registrations in one statement', () => {
    const { sql, params } = insertForRegistrations(['r1', 'r2'], {
      kind: ACTIVITY_KIND.REGISTRATION_ACKNOWLEDGEMENT_EXPIRED,
      actorType: 'system',
      source: ACTIVITY_SOURCE.ADMIN_PANEL,
      occurredAt: AT,
    });
    expect(sql).toMatch(/SELECT r\.attendee_id, r\.event_id, r\.id/);
    expect(sql).toMatch(/WHERE r\.id = ANY\(\$1::uuid\[\]\)/);
    expect(params[0]).toEqual(['r1', 'r2']);
    expect(params[1]).toBe('registration.acknowledgement_expired');
  });

  it('rejects an unknown result or actor type', () => {
    const base = {
      attendeeId: 'a',
      kind: ACTIVITY_KIND.CHECKIN_CHECKED_IN,
      source: ACTIVITY_SOURCE.DESK,
    };
    expect(() =>
      insertForAttendee({
        ...base,
        actorType: 'admin',
        result: 'maybe' as any,
      }),
    ).toThrow('Unknown activity result');
    expect(() =>
      insertForAttendee({ ...base, actorType: 'robot' as any }),
    ).toThrow('Unknown actor type');
  });
});

describe('ActivityService', () => {
  const entry = {
    attendeeId: 'att-1',
    kind: ACTIVITY_KIND.CHECKIN_UNDONE,
    actorType: 'system' as const,
    source: ACTIVITY_SOURCE.DESK,
  };

  it('never throws when the insert fails', async () => {
    const query = jest.fn().mockRejectedValue(new Error('connection lost'));
    const service = new ActivityService({ query } as unknown as DataSource);
    (service as any).logger = { error: jest.fn() };
    await expect(service.record(entry)).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledTimes(1);
    expect((service as any).logger.error).toHaveBeenCalledWith(
      expect.stringContaining('checkin.undone'),
    );
  });

  it('never throws on a bad input either', async () => {
    const query = jest.fn();
    const service = new ActivityService({ query } as unknown as DataSource);
    (service as any).logger = { error: jest.fn() };
    await expect(
      service.record({ ...entry, result: 'maybe' as any }),
    ).resolves.toBeUndefined();
    expect(query).not.toHaveBeenCalled();
  });

  it('skips the query when there are no registrations', async () => {
    const query = jest.fn();
    const service = new ActivityService({ query } as unknown as DataSource);
    await service.recordForRegistrations([], {
      kind: ACTIVITY_KIND.REGISTRATION_ACKNOWLEDGEMENT_EXPIRED,
      actorType: 'system',
      source: ACTIVITY_SOURCE.ADMIN_PANEL,
    });
    expect(query).not.toHaveBeenCalled();
  });
});

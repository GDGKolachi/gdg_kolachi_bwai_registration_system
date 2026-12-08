/* eslint-disable @typescript-eslint/no-unsafe-argument -- table rows passed as any on purpose */
import {
  MY_EVENT_LINK_DAYS,
  PASSWORD_RESET_MINUTES,
  attendeeToken,
  passwordProblem,
  passwordResetToken,
  readPasswordResetToken,
  resetTokenMatches,
  stationCode,
  stationCodeFrom,
  toPublicEntry,
  verifyAttendeeToken,
  verifyStationCode,
} from './me.util';

const ID = '3de31d95-26cb-43bd-9f0a-0214d07c067e';
const OTHER = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-02T12:00:00Z');
const DAY = 86_400_000;

describe('attendee tokens', () => {
  it('round-trips and stops working after the link lifetime', () => {
    const token = attendeeToken(ID, NOW);
    expect(verifyAttendeeToken(token, NOW)).toBe(ID);
    expect(
      verifyAttendeeToken(
        token,
        new Date(NOW.getTime() + (MY_EVENT_LINK_DAYS - 1) * DAY),
      ),
    ).toBe(ID);
    expect(
      verifyAttendeeToken(
        token,
        new Date(NOW.getTime() + (MY_EVENT_LINK_DAYS + 1) * DAY),
      ),
    ).toBeNull();
  });

  it('rejects tokens moved to another attendee or with a stretched expiry', () => {
    const [, exp, sig] = attendeeToken(ID, NOW).split('.');
    expect(verifyAttendeeToken(`${OTHER}.${exp}.${sig}`, NOW)).toBeNull();
    const later = (parseInt(exp, 36) + 1000).toString(36);
    expect(verifyAttendeeToken(`${ID}.${later}.${sig}`, NOW)).toBeNull();
  });

  it.each(['', 'nope', ID, `${ID}.zz`, `${ID}.zz.short`])('rejects %j', (t) => {
    expect(verifyAttendeeToken(t, NOW)).toBeNull();
  });
});

describe('station codes', () => {
  it('round-trips and cannot be forged for another action', () => {
    const code = stationCode(ID);
    expect(verifyStationCode(code)).toBe(ID);
    const sig = code.split('.')[1];
    expect(verifyStationCode(`${OTHER}.${sig}`)).toBeNull();
    expect(verifyStationCode('garbage')).toBeNull();
  });

  it('is not interchangeable with an attendee token', () => {
    const [, , sig] = attendeeToken(ID, NOW).split('.');
    expect(verifyStationCode(`${ID}.${sig}`)).toBeNull();
  });

  it('reads the code from a scanned URL or bare code', () => {
    const code = stationCode(ID);
    expect(
      stationCodeFrom(`https://register.gdgkolachi.com/station/${code}`),
    ).toBe(code);
    expect(stationCodeFrom(`https://x.test/station/${code}?utm=1`)).toBe(code);
    expect(stationCodeFrom(`  ${code} `)).toBe(code);
  });
});

describe('toPublicEntry (what attendees see of their history)', () => {
  const at = '2026-11-14T09:12:00Z';
  const row = (kind: string, extra: Record<string, unknown> = {}) => ({
    kind,
    result: 'accepted',
    occurred_at: at,
    metadata: {},
    ...extra,
  });

  it('words form submissions and edits', () => {
    expect(
      toPublicEntry(
        row('qr_action.scan', {
          action_name: 'Project submission',
          metadata: { action_type: 'form', points: 10 },
        }) as any,
      )?.text,
    ).toBe('Submitted “Project submission” (+10)');
    expect(
      toPublicEntry(
        row('qr_action.form_updated', {
          result: 'info',
          action_name: 'Feedback',
        }) as any,
      )?.text,
    ).toBe('Updated your answers to “Feedback”');
  });

  it('shows their own milestones in plain words', () => {
    expect(toPublicEntry(row('registration.created'))?.text).toBe(
      'You registered',
    );
    expect(
      toPublicEntry(
        row('registration.status_changed', {
          metadata: { from: 'pending', to: 'shortlisted' },
        }),
      )?.text,
    ).toBe('You were selected');
    expect(toPublicEntry(row('checkin.checked_in'))?.text).toBe('Checked in');
    expect(
      toPublicEntry(row('team.assigned', { metadata: { team_number: 7 } }))
        ?.text,
    ).toBe('Joined team 7');
    expect(
      toPublicEntry(
        row('qr_action.scan', {
          action_name: 'Cloud booth',
          metadata: { points: 10 },
        }),
      )?.text,
    ).toBe('Cloud booth (+10)');
  });

  it.each([
    ['refused scan', row('qr_action.scan', { result: 'rejected' })],
    ['duplicate scan', row('qr_action.scan', { result: 'duplicate' })],
    ['voided scan', row('qr_action.scan', { voided: true })],
    [
      'rejection',
      row('registration.status_changed', {
        metadata: { from: 'pending', to: 'rejected' },
      }),
    ],
    ['removal', row('registration.deleted')],
    [
      'backfill snapshot',
      row('registration.status_at_backfill', { result: 'info' }),
    ],
    ['refused exception', row('exception.rejected')],
    ['credits undone', row('credits.unconfirmed')],
    ['unknown kind', row('pool.membership_changed')],
  ])('hides %s', (_label, entry) => {
    expect(toPublicEntry(entry as any)).toBeNull();
  });
});

describe('password reset tokens', () => {
  const MIN = 60_000;

  it('round-trips for the hash it was issued for', () => {
    const token = passwordResetToken(ID, '$2b$10$old', NOW);
    const read = readPasswordResetToken(token, NOW);
    expect(read?.attendeeId).toBe(ID);
    expect(resetTokenMatches(read!.version, '$2b$10$old')).toBe(true);
  });

  it('stops matching once the password changed (single use)', () => {
    const read = readPasswordResetToken(passwordResetToken(ID, null, NOW), NOW);
    expect(resetTokenMatches(read!.version, null)).toBe(true);
    expect(resetTokenMatches(read!.version, '$2b$10$new')).toBe(false);
  });

  it('expires', () => {
    const token = passwordResetToken(ID, null, NOW);
    const later = new Date(NOW.getTime() + (PASSWORD_RESET_MINUTES + 1) * MIN);
    expect(readPasswordResetToken(token, later)).toBeNull();
  });

  it('rejects forged and swapped tokens', () => {
    const token = passwordResetToken(ID, null, NOW);
    expect(readPasswordResetToken(token.replace(ID, OTHER), NOW)).toBeNull();
    expect(readPasswordResetToken(token.slice(0, -1) + 'x', NOW)).toBeNull();
    expect(readPasswordResetToken(attendeeToken(ID, NOW), NOW)).toBeNull();
  });
});

describe('passwordProblem', () => {
  it.each([
    ['short', 'abc', /at least/],
    ['spaces only', '         ', /only spaces/],
    ['over bcrypt limit', 'x'.repeat(73), /at most/],
  ])('refuses %s', (_l, pw, re) => {
    expect(passwordProblem(pw)).toMatch(re);
  });

  it('accepts a normal password', () => {
    expect(passwordProblem('kolachi-2026')).toBeNull();
  });
});

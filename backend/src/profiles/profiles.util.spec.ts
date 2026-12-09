import {
  deriveOutcome,
  isPastEvent,
  summarize,
  todayInEventZone,
} from './profiles.util';

const TODAY = '2026-12-02';
const PAST = '2026-11-14';
const FUTURE = '2026-12-12';

const reg = (over: Partial<Parameters<typeof deriveOutcome>[0]> = {}) => ({
  status: 'confirmed',
  checked_in: false,
  deleted_at: null,
  acknowledgement_expired: false,
  ...over,
});

describe('todayInEventZone', () => {
  it('uses the event offset, not UTC', () => {
    // 20:30 UTC on the 2nd is already the 3rd in Karachi (+05:00).
    const late = new Date('2026-12-02T20:30:00Z');
    expect(todayInEventZone(late, '+05:00')).toBe('2026-12-03');
    expect(todayInEventZone(late, '+00:00')).toBe('2026-12-02');
    expect(todayInEventZone(new Date('2026-12-02T02:00:00Z'), '-05:00')).toBe(
      '2026-12-01',
    );
  });
});

describe('isPastEvent', () => {
  it('compares dates and treats unreadable ones as not past', () => {
    expect(isPastEvent(PAST, TODAY)).toBe(true);
    expect(isPastEvent(TODAY, TODAY)).toBe(false);
    expect(isPastEvent(FUTURE, TODAY)).toBe(false);
    expect(isPastEvent('14 Nov', TODAY)).toBe(false);
    expect(isPastEvent(null, TODAY)).toBe(false);
  });
});

describe('deriveOutcome', () => {
  it.each([
    [
      'removed beats everything',
      reg({ deleted_at: '2026-11-01', checked_in: true }),
      PAST,
      'removed',
    ],
    ['checked in', reg({ checked_in: true }), PAST, 'attended'],
    [
      'attended status without the flag',
      reg({ status: 'attended' }),
      PAST,
      'attended',
    ],
    ['rejected', reg({ status: 'rejected' }), PAST, 'not_selected'],
    [
      'spot released',
      reg({ status: 'shortlisted', acknowledgement_expired: true }),
      PAST,
      'spot_released',
    ],
    [
      'seat, past, no check-in',
      reg({ status: 'shortlisted' }),
      PAST,
      'no_show',
    ],
    ['seat, upcoming', reg(), FUTURE, 'upcoming'],
    ['seat, today', reg(), TODAY, 'upcoming'],
    ['pending, past', reg({ status: 'pending' }), PAST, 'waitlisted'],
    ['pending, upcoming', reg({ status: 'pending' }), FUTURE, 'applied'],
  ])('%s', (_label, input, date, key) => {
    expect(deriveOutcome(input, date, TODAY).key).toBe(key);
  });

  it('gives a readable label', () => {
    expect(deriveOutcome(reg(), PAST, TODAY).label).toBe('No-show');
  });
});

describe('summarize', () => {
  it('counts show-up over past seats only', () => {
    const s = summarize(
      [
        { ...reg({ checked_in: true }), event_date: '2026-04-12' }, // attended
        { ...reg({ checked_in: true }), event_date: '2026-09-20' }, // attended
        { ...reg(), event_date: '2026-08-02' }, // no-show
        { ...reg({ status: 'rejected' }), event_date: '2026-06-10' }, // not a seat
        { ...reg(), event_date: FUTURE }, // upcoming, not counted yet
        {
          ...reg({ deleted_at: '2026-05-01', checked_in: true }),
          event_date: '2026-05-01',
        }, // removed
      ],
      TODAY,
    );
    expect(s).toEqual({
      events_registered: 5,
      events_attended: 2,
      seated_past: 3,
      no_shows: 1,
      show_up_rate: 0.67,
    });
  });

  it('has no rate without a past seat', () => {
    expect(
      summarize([{ ...reg(), event_date: FUTURE }], TODAY).show_up_rate,
    ).toBeNull();
    expect(summarize([], TODAY).events_registered).toBe(0);
  });
});

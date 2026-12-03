import { normalizeAgenda, withTimes } from './agenda.util';

describe('normalizeAgenda', () => {
  it('sorts by start, pads times, defaults kind and keeps ids', () => {
    const out = normalizeAgenda([
      { start: '9:30', minutes: 10, title: ' Welcome ', id: 'welcome' },
      { start: '09:00', minutes: 30, title: 'Check-in', kind: 'session' },
      { start: '17:15', minutes: 0, title: 'Form due', kind: 'deadline' },
    ]);
    expect(out.map((i) => i.start)).toEqual(['09:00', '09:30', '17:15']);
    expect(out[1]).toMatchObject({
      id: 'welcome',
      title: 'Welcome',
      kind: 'session',
      description: null,
    });
    expect(out[2].minutes).toBe(0);
    expect(out[0].id).toMatch(/^[\w-]{4,40}$/);
  });

  it.each([
    [[{ start: '25:00', title: 'x' }], 'start must be a time'],
    [[{ start: '09:00', title: '' }], 'a title is required'],
    [[{ start: '09:00', title: 'x', minutes: -5 }], 'minutes must be'],
    ['nope', 'must be a list'],
  ])('rejects %j', (input, message) => {
    expect(() => normalizeAgenda(input)).toThrow(message);
  });

  it('treats null as an empty agenda and unknown kinds as sessions', () => {
    expect(normalizeAgenda(null)).toEqual([]);
    expect(
      normalizeAgenda([{ start: '10:00', title: 'x', kind: 'party' }])[0].kind,
    ).toBe('session');
  });
});

describe('withTimes', () => {
  it('reads wall-clock times in the event offset', () => {
    const [it] = withTimes(
      [
        {
          id: 'a',
          start: '09:00',
          minutes: 30,
          title: 'x',
          description: null,
          kind: 'session',
        },
      ],
      '2026-12-05',
      '+05:00',
    );
    expect(it.starts_at).toBe('2026-12-05T04:00:00.000Z');
    expect(it.ends_at).toBe('2026-12-05T04:30:00.000Z');
  });

  it('returns nothing for an unreadable date', () => {
    expect(
      withTimes(
        [
          {
            id: 'a',
            start: '09:00',
            minutes: 30,
            title: 'x',
            description: null,
            kind: 'session',
          },
        ],
        'TBA',
        '+05:00',
      ),
    ).toEqual([]);
  });
});

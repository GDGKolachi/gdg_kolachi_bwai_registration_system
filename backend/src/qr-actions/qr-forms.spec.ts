import { checkAnswers, normalizeForm } from './qr-forms';

const form = () =>
  normalizeForm({
    intro: '  Tell us about your project ',
    allow_edit: true,
    fields: [
      { id: 'sec', type: 'section', label: 'Your project', required: true },
      { id: 'name', type: 'short_text', label: 'Project name', required: true },
      { id: 'repo', type: 'url', label: 'Repository' },
      {
        id: 'track',
        type: 'multiple_choice',
        label: 'Track',
        options: ['AI', 'Web', 'AI', ' '],
        allow_other: true,
        required: true,
      },
      {
        id: 'stack',
        type: 'checkboxes',
        label: 'Stack',
        options: ['Gemini', 'Firebase', 'Flutter'],
        max: 2,
      },
      {
        id: 'size',
        type: 'dropdown',
        label: 'Team size',
        options: ['1', '2', '3+'],
      },
      { id: 'fun', type: 'linear_scale', label: 'Fun', min: 1, max: 5 },
      { id: 'stars', type: 'rating', label: 'Rating', max: 5 },
      { id: 'hours', type: 'number', label: 'Hours', min: 0, max: 48 },
      { id: 'day', type: 'date', label: 'Day' },
      { id: 'at', type: 'time', label: 'At' },
      { id: 'mail', type: 'email', label: 'Email' },
    ],
  });

describe('normalizeForm', () => {
  it('trims text, drops blank and repeated options, and never requires sections', () => {
    const f = form();
    expect(f.intro).toBe('Tell us about your project');
    expect(f.allow_edit).toBe(true);
    expect(f.fields[0].required).toBe(false);
    expect(f.fields[3].options).toEqual(['AI', 'Web']);
    expect(f.fields.find((x) => x.id === 'size')?.allow_other).toBeUndefined();
  });

  it('defaults scales and ratings', () => {
    const f = normalizeForm({
      fields: [
        { id: 'a', type: 'linear_scale', label: 'A' },
        { id: 'b', type: 'rating', label: 'B' },
      ],
    });
    expect(f.fields[0]).toMatchObject({ min: 1, max: 5 });
    expect(f.fields[1]).toMatchObject({ max: 5 });
    expect(f.allow_edit).toBe(false);
  });

  it.each([
    [{ fields: [] }, 'at least one question'],
    [
      { fields: [{ id: 's', type: 'section', label: 'Only a heading' }] },
      'at least one question',
    ],
    [{ fields: [{ id: 'a', type: 'nope', label: 'A' }] }, 'unknown type'],
    [
      { fields: [{ id: 'a', type: 'short_text', label: ' ' }] },
      'the question is required',
    ],
    [
      {
        fields: [
          { id: 'a', type: 'short_text', label: 'A' },
          { id: 'a', type: 'short_text', label: 'B' },
        ],
      },
      'repeats the id',
    ],
    [
      { fields: [{ id: 'a', type: 'dropdown', label: 'A', options: [] }] },
      'at least one option',
    ],
    [
      { fields: [{ id: 'a', type: 'linear_scale', label: 'A', max: 11 }] },
      'between 2 and 10',
    ],
    [
      {
        fields: [
          {
            id: 'a',
            type: 'checkboxes',
            label: 'A',
            options: ['x'],
            min: 3,
            max: 2,
          },
        ],
      },
      'minimum is more',
    ],
  ])('refuses %j', (input, message) => {
    expect(() => normalizeForm(input)).toThrow(message);
  });
});

describe('checkAnswers', () => {
  it('stores answers in form order with the question wording, skipping sections', () => {
    const out = checkAnswers(form(), {
      name: '  Gemini helper ',
      repo: 'https://github.com/x/y',
      track: 'Data',
      stack: ['Flutter', 'Gemini'],
      size: '2',
      fun: 4,
      stars: '5',
      hours: '12',
      day: '2026-12-13',
      at: '14:30',
      mail: 'a@b.co',
    });
    expect(out.map((a) => a.id)).toEqual([
      'name',
      'repo',
      'track',
      'stack',
      'size',
      'fun',
      'stars',
      'hours',
      'day',
      'at',
      'mail',
    ]);
    expect(out[0]).toEqual({
      id: 'name',
      label: 'Project name',
      type: 'short_text',
      value: 'Gemini helper',
    });
    expect(out[2].value).toBe('Data'); // "Other" is allowed on this question
    expect(out[3].value).toEqual(['Gemini', 'Flutter']); // form order
    expect(out[6].value).toBe(5);
    expect(out[7].value).toBe(12);
  });

  it('keeps unanswered optional questions as null', () => {
    const out = checkAnswers(form(), { name: 'X', track: 'AI' });
    expect(out.find((a) => a.id === 'repo')?.value).toBeNull();
  });

  it.each([
    [{ track: 'AI' }, 'Please answer “Project name”'],
    [{ name: 'X' }, 'Please answer “Track”'],
    [{ name: 'X', track: 'AI', repo: 'github.com/x' }, 'https://'],
    [{ name: 'X', track: 'AI', size: '4' }, 'Pick one of the options'],
    [
      { name: 'X', track: 'AI', stack: ['Gemini', 'Firebase', 'Flutter'] },
      'at most 2',
    ],
    [{ name: 'X', track: 'AI', stack: ['Rust'] }, 'Pick from the options'],
    [{ name: 'X', track: 'AI', fun: 6 }, 'from 1 to 5'],
    [{ name: 'X', track: 'AI', hours: 49 }, 'at most 48'],
    [{ name: 'X', track: 'AI', day: '13/12/2026' }, 'needs a date'],
    [{ name: 'X', track: 'AI', at: '25:00' }, 'needs a time'],
    [{ name: 'X', track: 'AI', mail: 'nope' }, 'email address'],
  ])('refuses %j', (answers, message) => {
    expect(() => checkAnswers(form(), answers)).toThrow(message);
  });
});

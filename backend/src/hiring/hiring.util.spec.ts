import { AdminRole } from '../common/enums/admin-role.enum';
import { effectivePermissions } from '../common/permissions';
import type { AssessmentQuestion } from '../assessments/assessment.util';
import {
  canSeeHiringEvent,
  isCustom,
  normalizeScoring,
  rubric,
  rubricMax,
  sheetAnswers,
} from './hiring.util';

describe('hiring partner role', () => {
  it('holds only the candidates sheet', () => {
    expect(effectivePermissions(AdminRole.HIRING_PARTNER, null)).toEqual([
      'hiring.view',
    ]);
  });

  it('gives organizers the sheet, and leaves volunteers and mentors without it', () => {
    expect(effectivePermissions(AdminRole.ORGANIZER, null)).toContain(
      'hiring.view',
    );
    expect(effectivePermissions(AdminRole.VOLUNTEER, null)).not.toContain(
      'hiring.view',
    );
    expect(effectivePermissions(AdminRole.MENTOR, null)).not.toContain(
      'hiring.view',
    );
  });
});

describe('canSeeHiringEvent', () => {
  it('limits a scoped account to its events', () => {
    const partner = { role: AdminRole.HIRING_PARTNER, event_ids: ['a'] };
    expect(canSeeHiringEvent(partner, 'a')).toBe(true);
    expect(canSeeHiringEvent(partner, 'b')).toBe(false);
  });

  it('shows a hiring partner with no events nothing at all', () => {
    expect(
      canSeeHiringEvent(
        { role: AdminRole.HIRING_PARTNER, event_ids: null },
        'a',
      ),
    ).toBe(false);
    expect(
      canSeeHiringEvent({ role: AdminRole.HIRING_PARTNER, event_ids: [] }, 'a'),
    ).toBe(false);
  });

  it('lets an unscoped organizer see every event', () => {
    expect(
      canSeeHiringEvent({ role: AdminRole.ORGANIZER, event_ids: null }, 'a'),
    ).toBe(true);
  });

  it('never matches a missing event id', () => {
    expect(
      canSeeHiringEvent({ role: AdminRole.ORGANIZER, event_ids: null }, null),
    ).toBe(false);
  });
});

const questions: AssessmentQuestion[] = [
  {
    id: 'idea',
    type: 'choice',
    label: 'Whose idea was it?',
    options: [
      { label: 'Someone handed me a spec.', points: 0 },
      { label: 'I proposed it.', points: 1 },
    ],
  },
  { id: 'problem', type: 'text', label: 'What problem was it solving?' },
];

describe('rubric', () => {
  it('shows the event\u2019s points when the reviewer changed nothing', () => {
    const r = rubric(questions, null);
    expect(r[0].options).toEqual([
      { label: 'Someone handed me a spec.', points: 0, event_points: 0 },
      { label: 'I proposed it.', points: 1, event_points: 1 },
    ]);
    expect(r[1]).toEqual({
      id: 'problem',
      type: 'text',
      label: 'What problem was it solving?',
      options: [],
    });
    expect(isCustom(r)).toBe(false);
    expect(rubricMax(r)).toBe(1);
  });

  it('applies the reviewer\u2019s own points and keeps the event\u2019s beside them', () => {
    const r = rubric(questions, {
      idea: { 'I proposed it.': 5, 'Someone handed me a spec.': 2 },
    });
    expect(r[0].options).toEqual([
      { label: 'Someone handed me a spec.', points: 2, event_points: 0 },
      { label: 'I proposed it.', points: 5, event_points: 1 },
    ]);
    expect(isCustom(r)).toBe(true);
    expect(rubricMax(r)).toBe(5);
  });

  it('ignores points for a question or option that no longer exists, and junk', () => {
    const r = rubric(questions, {
      gone: { x: 9 },
      idea: { 'An old option': 9, 'I proposed it.': 'lots' },
    });
    expect(r[0].options.map((o) => o.points)).toEqual([0, 1]);
    expect(isCustom(r)).toBe(false);
    expect(isCustom(rubric(questions, 'nonsense'))).toBe(false);
  });
});

describe('normalizeScoring', () => {
  it('keeps only what differs from the event\u2019s scoring', () => {
    expect(
      normalizeScoring(questions, {
        idea: { 'I proposed it.': 3, 'Someone handed me a spec.': 0 },
      }),
    ).toEqual({ idea: { 'I proposed it.': 3 } });
  });

  it('returns null when nothing differs, or for a reset', () => {
    expect(
      normalizeScoring(questions, { idea: { 'I proposed it.': 1 } }),
    ).toBeNull();
    expect(normalizeScoring(questions, {})).toBeNull();
    expect(normalizeScoring(questions, null)).toBeNull();
  });

  it('drops questions and options the event does not have, and written answers', () => {
    expect(
      normalizeScoring(questions, {
        gone: { x: 4 },
        problem: { anything: 4 },
        idea: { 'An old option': 4 },
      }),
    ).toBeNull();
  });

  it('rejects points that are not whole numbers from 0 to 100', () => {
    for (const bad of [-1, 101, 1.5, '3', null, NaN]) {
      expect(() =>
        normalizeScoring(questions, { idea: { 'I proposed it.': bad } }),
      ).toThrow(/whole number/);
    }
    expect(() => normalizeScoring(questions, [])).toThrow(/object/);
  });
});

describe('sheetAnswers', () => {
  it('keeps question order and gives each answer its points', () => {
    expect(
      sheetAnswers(rubric(questions, null), {
        problem: 'Slow refunds',
        idea: 'I proposed it.',
      }),
    ).toEqual([
      { question_id: 'idea', text: 'I proposed it.', points: 1 },
      { question_id: 'problem', text: 'Slow refunds', points: 0 },
    ]);
  });

  it('scores with the reviewer\u2019s points when they set their own', () => {
    const mine = rubric(questions, {
      idea: { 'Someone handed me a spec.': 2 },
    });
    expect(
      sheetAnswers(mine, { idea: 'Someone handed me a spec.' })[0].points,
    ).toBe(2);
  });

  it('gives nothing for an option that no longer exists or a missing answer', () => {
    const r = rubric(questions, null);
    expect(sheetAnswers(r, { idea: 'An old option' })[0]).toEqual({
      question_id: 'idea',
      text: 'An old option',
      points: 0,
    });
    expect(sheetAnswers(r, null)).toEqual([
      { question_id: 'idea', text: '', points: 0 },
      { question_id: 'problem', text: '', points: 0 },
    ]);
  });
});

import { BadRequestException } from '@nestjs/common';
import {
  normalizeAssessmentConfig,
  normalizeFormFields,
  publicAssessment,
  scoreAnswers,
  maxScore,
} from './assessment.util';

const raw = {
  enabled: true,
  partner_name: 'Acme',
  questions: [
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
  ],
};

describe('normalizeAssessmentConfig', () => {
  it('returns null when cleared', () => {
    expect(normalizeAssessmentConfig(null)).toBeNull();
    expect(normalizeAssessmentConfig(undefined)).toBeNull();
  });

  it('fills defaults and keeps questions', () => {
    const cfg = normalizeAssessmentConfig(raw)!;
    expect(cfg.enabled).toBe(true);
    expect(cfg.title).toBeTruthy();
    expect(cfg.consent_text).toContain('Acme');
    expect(cfg.questions).toHaveLength(2);
    expect(cfg.questions[0].options).toHaveLength(2);
  });

  it('rejects an enabled assessment with no questions', () => {
    expect(() =>
      normalizeAssessmentConfig({ enabled: true, questions: [] }),
    ).toThrow(BadRequestException);
  });

  it('rejects a choice question with fewer than two options', () => {
    expect(() =>
      normalizeAssessmentConfig({
        enabled: true,
        questions: [
          {
            type: 'choice',
            label: 'Q',
            options: [{ label: 'Only', points: 1 }],
          },
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('gives duplicate or missing ids a unique id', () => {
    const cfg = normalizeAssessmentConfig({
      enabled: false,
      questions: [
        { id: 'a', type: 'text', label: 'One' },
        { id: 'a', type: 'text', label: 'Two' },
        { type: 'text', label: 'Three' },
      ],
    })!;
    expect(new Set(cfg.questions.map((q) => q.id)).size).toBe(3);
  });
});

describe('publicAssessment', () => {
  it('strips points', () => {
    const pub = publicAssessment(normalizeAssessmentConfig(raw));
    expect(JSON.stringify(pub)).not.toContain('points');
    expect(pub!.questions[0].options).toEqual([
      'Someone handed me a spec.',
      'I proposed it.',
    ]);
  });

  it('is null when disabled or missing', () => {
    expect(publicAssessment(null)).toBeNull();
    expect(
      publicAssessment(normalizeAssessmentConfig({ ...raw, enabled: false })),
    ).toBeNull();
  });
});

describe('scoreAnswers', () => {
  const cfg = normalizeAssessmentConfig(raw)!;

  it('scores choice answers and keeps text answers', () => {
    const result = scoreAnswers(cfg, {
      idea: 'I proposed it.',
      problem: ' Slow checkout ',
    });
    expect(result.score).toBe(1);
    expect(result.max_score).toBe(maxScore(cfg));
    expect(result.answers).toEqual({
      idea: 'I proposed it.',
      problem: 'Slow checkout',
    });
  });

  it('requires every question', () => {
    expect(() => scoreAnswers(cfg, { idea: 'I proposed it.' })).toThrow(
      BadRequestException,
    );
  });

  it('rejects an answer that is not an option', () => {
    expect(() =>
      scoreAnswers(cfg, { idea: 'Something else', problem: 'x' }),
    ).toThrow(BadRequestException);
  });

  it('rejects over-long text', () => {
    expect(() =>
      scoreAnswers(cfg, { idea: 'I proposed it.', problem: 'x'.repeat(601) }),
    ).toThrow(BadRequestException);
  });
});

describe('normalizeFormFields', () => {
  it('trims the label and clears empty values', () => {
    expect(
      normalizeFormFields({ motivation_label: '  Why?  ' }).motivation_label,
    ).toBe('Why?');
    expect(
      normalizeFormFields({ motivation_label: '  ' }).motivation_label,
    ).toBeNull();
    expect(normalizeFormFields({ form_theme: '' }).form_theme).toBeNull();
  });

  it('rejects an unknown theme', () => {
    expect(() => normalizeFormFields({ form_theme: 'neon' })).toThrow(
      BadRequestException,
    );
    expect(normalizeFormFields({ form_theme: 'devfest-2026' }).form_theme).toBe(
      'devfest-2026',
    );
  });

  it('leaves untouched fields alone', () => {
    expect(normalizeFormFields({ title: 'x' } as any)).toEqual({ title: 'x' });
  });
});

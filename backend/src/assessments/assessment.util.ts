import { BadRequestException } from '@nestjs/common';

/**
 * Per-event hiring assessment: an optional block of extra questions on the
 * registration form. The whole definition lives on the event row
 * (`events.assessment`), so organisers edit it per event from the admin form;
 * answers land in `assessment_responses`, one row per registration.
 */

export type AssessmentQuestionType = 'choice' | 'text';

export interface AssessmentOption {
  label: string;
  /** Scoring weight. Never sent to the public form. */
  points: number;
}

export interface AssessmentQuestion {
  id: string;
  type: AssessmentQuestionType;
  label: string;
  options?: AssessmentOption[];
}

export interface AssessmentConfig {
  enabled: boolean;
  title: string;
  intro: string;
  partner_name: string;
  consent_text: string;
  questions: AssessmentQuestion[];
}

/** An extra multiple-choice question every registrant answers (`events.extra_questions`). */
export interface ExtraQuestion {
  id: string;
  label: string;
  options: string[];
}

export const MAX_EXTRA_QUESTIONS = 10;
export const MAX_ASSESSMENT_QUESTIONS = 20;
export const MAX_ASSESSMENT_OPTIONS = 10;
export const MAX_ASSESSMENT_TEXT_LENGTH = 600;

/** Themes the public registration form can wear. null = the default light look. */
export const FORM_THEMES = ['devfest-2026'] as const;

export const DEFAULT_ASSESSMENT_TITLE = "I'm open to product engineering roles";
export const DEFAULT_ASSESSMENT_INTRO =
  'Tick this to answer a few extra questions. A hiring partner reviews them and may invite you to a short conversation at the event.';

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function defaultConsent(partner: string): string {
  return `Share these answers and my LinkedIn profile with ${partner || "the event's hiring partner"}.`;
}

/**
 * Validates what the admin form sends and returns the shape that is stored.
 * null / undefined clears the assessment for the event.
 */
export function normalizeAssessmentConfig(
  raw: unknown,
): AssessmentConfig | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('Hiring assessment must be an object.');
  }
  const input = raw as Record<string, unknown>;
  const enabled = input.enabled === true;
  const rawQuestions = Array.isArray(input.questions) ? input.questions : [];
  if (rawQuestions.length > MAX_ASSESSMENT_QUESTIONS) {
    throw new BadRequestException(
      `A hiring assessment can have at most ${MAX_ASSESSMENT_QUESTIONS} questions.`,
    );
  }

  const seen = new Set<string>();
  const questions: AssessmentQuestion[] = (rawQuestions as unknown[]).map(
    (rawQuestion, index): AssessmentQuestion => {
      const q = record(rawQuestion);
      const label = str(q.label, 300);
      if (!label)
        throw new BadRequestException(
          `Hiring question ${index + 1} needs a label.`,
        );
      let id = str(q.id, 40).replace(/[^A-Za-z0-9_-]/g, '');
      if (!id || seen.has(id)) id = `q${index + 1}`;
      while (seen.has(id)) id = `${id}_`;
      seen.add(id);

      if (q.type === 'text') return { id, type: 'text', label };

      const rawOptions: unknown[] = Array.isArray(q.options) ? q.options : [];
      const options: AssessmentOption[] = rawOptions
        .map((rawOption) => {
          const o = record(rawOption);
          const points = Number(o.points);
          return {
            label: str(o.label, 200),
            points: Number.isFinite(points)
              ? Math.max(0, Math.min(100, points))
              : 0,
          };
        })
        .filter((o) => o.label);
      if (options.length < 2) {
        throw new BadRequestException(
          `Hiring question ${index + 1} needs at least two options.`,
        );
      }
      if (options.length > MAX_ASSESSMENT_OPTIONS) {
        throw new BadRequestException(
          `Hiring question ${index + 1} can have at most ${MAX_ASSESSMENT_OPTIONS} options.`,
        );
      }
      if (new Set(options.map((o) => o.label)).size !== options.length) {
        throw new BadRequestException(
          `Hiring question ${index + 1} has duplicate options.`,
        );
      }
      return { id, type: 'choice', label, options };
    },
  );

  if (enabled && questions.length === 0) {
    throw new BadRequestException(
      'Add at least one question before enabling the hiring assessment.',
    );
  }

  const partner = str(input.partner_name, 120);
  return {
    enabled,
    title: str(input.title, 160) || DEFAULT_ASSESSMENT_TITLE,
    intro: str(input.intro, 600) || DEFAULT_ASSESSMENT_INTRO,
    partner_name: partner,
    consent_text: str(input.consent_text, 400) || defaultConsent(partner),
    questions,
  };
}

/** What the public event endpoints return: no points, and nothing when it is off. */
export function publicAssessment(config: AssessmentConfig | null | undefined) {
  if (!config || !config.enabled || !config.questions?.length) return null;
  return {
    title: config.title,
    intro: config.intro,
    partner_name: config.partner_name,
    consent_text: config.consent_text,
    questions: config.questions.map((q) =>
      q.type === 'choice'
        ? {
            id: q.id,
            type: q.type,
            label: q.label,
            options: (q.options ?? []).map((o) => o.label),
          }
        : { id: q.id, type: q.type, label: q.label },
    ),
  };
}

export function maxScore(config: AssessmentConfig): number {
  return config.questions.reduce((sum, q) => {
    if (q.type !== 'choice') return sum;
    return sum + Math.max(0, ...(q.options ?? []).map((o) => o.points));
  }, 0);
}

/**
 * Checks a submitted answer set against the event's questions and scores it.
 * Every question must be answered; choice answers must be one of the options.
 */
export function scoreAnswers(config: AssessmentConfig, rawAnswers: unknown) {
  const input =
    rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)
      ? (rawAnswers as Record<string, unknown>)
      : {};
  const answers: Record<string, string> = {};
  let score = 0;
  for (const q of config.questions) {
    const value =
      typeof input[q.id] === 'string' ? (input[q.id] as string).trim() : '';
    if (!value) throw new BadRequestException(`Please answer: ${q.label}`);
    if (q.type === 'choice') {
      const option = (q.options ?? []).find((o) => o.label === value);
      if (!option)
        throw new BadRequestException(
          `Please choose a valid option for: ${q.label}`,
        );
      score += option.points;
    } else if (value.length > MAX_ASSESSMENT_TEXT_LENGTH) {
      throw new BadRequestException(
        `Please keep your answer under ${MAX_ASSESSMENT_TEXT_LENGTH} characters: ${q.label}`,
      );
    }
    answers[q.id] = value;
  }
  return { answers, score, max_score: maxScore(config) };
}

/**
 * Validates the extra registration questions the admin form sends. They are
 * single-choice only and required for everyone who registers. An empty list
 * clears the column.
 */
export function normalizeExtraQuestions(raw: unknown): ExtraQuestion[] | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw)) {
    throw new BadRequestException('Extra questions must be a list.');
  }
  if (raw.length > MAX_EXTRA_QUESTIONS) {
    throw new BadRequestException(
      `A registration form can have at most ${MAX_EXTRA_QUESTIONS} extra questions.`,
    );
  }
  const seen = new Set<string>();
  const questions = (raw as unknown[]).map((rawQuestion, index) => {
    const q = record(rawQuestion);
    const label = str(q.label, 300);
    if (!label) {
      throw new BadRequestException(
        `Extra question ${index + 1} needs a label.`,
      );
    }
    let id = str(q.id, 40).replace(/[^A-Za-z0-9_-]/g, '');
    if (!id || seen.has(id)) id = `x${index + 1}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    const rawOptions: unknown[] = Array.isArray(q.options) ? q.options : [];
    const options = rawOptions.map((o) => str(o, 200)).filter(Boolean);
    if (options.length < 2) {
      throw new BadRequestException(
        `Extra question ${index + 1} needs at least two options.`,
      );
    }
    if (options.length > MAX_ASSESSMENT_OPTIONS) {
      throw new BadRequestException(
        `Extra question ${index + 1} can have at most ${MAX_ASSESSMENT_OPTIONS} options.`,
      );
    }
    if (new Set(options).size !== options.length) {
      throw new BadRequestException(
        `Extra question ${index + 1} has duplicate options.`,
      );
    }
    return { id, label, options };
  });
  return questions.length ? questions : null;
}

/**
 * Checks a registrant's answers to the event's extra questions: every question
 * needs one of its own options. Returns the cleaned answers, or null when the
 * event has no extra questions.
 */
export function checkExtraAnswers(
  questions: ExtraQuestion[] | null | undefined,
  rawAnswers: unknown,
): Record<string, string> | null {
  if (!questions?.length) return null;
  const input = record(rawAnswers);
  const answers: Record<string, string> = {};
  for (const q of questions) {
    const value =
      typeof input[q.id] === 'string' ? (input[q.id] as string).trim() : '';
    if (!value) throw new BadRequestException(`Please answer: ${q.label}`);
    if (!q.options.includes(value)) {
      throw new BadRequestException(
        `Please choose a valid option for: ${q.label}`,
      );
    }
    answers[q.id] = value;
  }
  return answers;
}

/** Normalises the per-event registration form settings in place (create and update). */
export function normalizeFormFields<
  T extends {
    motivation_label?: any;
    form_theme?: any;
    assessment?: any;
    extra_questions?: any;
  },
>(data: T): T {
  if (data.motivation_label !== undefined) {
    data.motivation_label = str(data.motivation_label, 200) || null;
  }
  if (data.form_theme !== undefined) {
    const theme = str(data.form_theme, 64);
    if (theme && !(FORM_THEMES as readonly string[]).includes(theme)) {
      throw new BadRequestException(`Unknown form theme "${theme}".`);
    }
    data.form_theme = theme || null;
  }
  if (data.assessment !== undefined) {
    data.assessment = normalizeAssessmentConfig(data.assessment);
  }
  if (data.extra_questions !== undefined) {
    data.extra_questions = normalizeExtraQuestions(data.extra_questions);
  }
  return data;
}

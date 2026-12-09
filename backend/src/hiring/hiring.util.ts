import { BadRequestException } from '@nestjs/common';
import { AdminRole } from '../common/enums/admin-role.enum';
import { canWorkOnEvent } from '../access/access.util';
import type { AssessmentQuestion } from '../assessments/assessment.util';

/** A reviewer's own call on a candidate. 'none' = not reviewed yet. */
export const HIRING_DECISIONS = ['none', 'shortlist', 'maybe', 'pass'] as const;
export type HiringDecision = (typeof HIRING_DECISIONS)[number];

export const MAX_HIRING_NOTE_LENGTH = 2000;
/** Same ceiling the event form puts on an option's points. */
export const MAX_OPTION_POINTS = 100;

interface Viewer {
  role?: string;
  event_ids?: string[] | null;
}

/**
 * Whether this account may see an event's candidates. Like every other event
 * scope, no scope means every event, with one exception: a hiring partner
 * with no events sees nothing. The users page refuses to save one that way,
 * so this only matters if the row was changed some other way.
 */
export function canSeeHiringEvent(
  user: Viewer | undefined,
  eventId: string | null | undefined,
): boolean {
  if (!eventId) return false;
  if (user?.role === AdminRole.HIRING_PARTNER && !user.event_ids?.length) {
    return false;
  }
  return canWorkOnEvent(user, eventId);
}

/** A reviewer's own points: question id -> option label -> points. */
export type ScoringOverride = Record<string, Record<string, number>>;

export interface RubricOption {
  label: string;
  /** What this reviewer's sheet gives the answer. */
  points: number;
  /** What the event's own scoring gives it. */
  event_points: number;
}

export interface RubricQuestion {
  id: string;
  type: 'choice' | 'text';
  label: string;
  /** Empty for a written answer, which is read, not scored. */
  options: RubricOption[];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * The scoring a reviewer sees: every question, each option's points for them
 * and for the event. An override naming a question or option that has since
 * been edited away is simply not used.
 */
export function rubric(
  questions: AssessmentQuestion[],
  override: unknown,
): RubricQuestion[] {
  const mine = asRecord(override);
  return questions.map((q) => {
    const forQuestion = asRecord(mine[q.id]);
    return {
      id: q.id,
      type: q.type,
      label: q.label,
      options:
        q.type === 'choice'
          ? (q.options ?? []).map((o) => {
              const own = forQuestion[o.label];
              return {
                label: o.label,
                points:
                  typeof own === 'number' && Number.isFinite(own)
                    ? own
                    : o.points,
                event_points: o.points,
              };
            })
          : [],
    };
  });
}

export function isCustom(questions: RubricQuestion[]): boolean {
  return questions.some((q) =>
    q.options.some((o) => o.points !== o.event_points),
  );
}

/** The most a candidate can score: the best option of every choice question. */
export function rubricMax(questions: RubricQuestion[]): number {
  return questions.reduce(
    (sum, q) =>
      q.options.length
        ? sum + Math.max(0, ...q.options.map((o) => o.points))
        : sum,
    0,
  );
}

/**
 * Checks the points a reviewer sends and keeps only what differs from the
 * event's scoring. Returns null when nothing differs, which means "use the
 * event's scoring". Questions and options the event does not have are ignored.
 */
export function normalizeScoring(
  questions: AssessmentQuestion[],
  raw: unknown,
): ScoringOverride | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('Scoring must be an object.');
  }
  const input = raw as Record<string, unknown>;
  const out: ScoringOverride = {};
  for (const q of questions) {
    if (q.type !== 'choice') continue;
    const forQuestion = asRecord(input[q.id]);
    for (const o of q.options ?? []) {
      const value = forQuestion[o.label];
      if (value === undefined) continue;
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > MAX_OPTION_POINTS
      ) {
        throw new BadRequestException(
          `Points must be a whole number from 0 to ${MAX_OPTION_POINTS}: ${q.label}`,
        );
      }
      if (value !== o.points) (out[q.id] ??= {})[o.label] = value;
    }
  }
  return Object.keys(out).length ? out : null;
}

export interface SheetAnswer {
  question_id: string;
  text: string;
  /** Points this answer earned under the reviewer's scoring. */
  points: number;
}

/**
 * One candidate's answers in question order, with the points each earned. An
 * answer naming an option that was edited away since earns nothing rather
 * than a guess.
 */
export function sheetAnswers(
  questions: RubricQuestion[],
  answers: Record<string, unknown> | null | undefined,
): SheetAnswer[] {
  return questions.map((q) => {
    const raw = answers?.[q.id];
    const text = typeof raw === 'string' ? raw : '';
    const option = q.options.find((o) => o.label === text);
    return { question_id: q.id, text, points: option?.points ?? 0 };
  });
}

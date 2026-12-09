/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- raw SQL rows */
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { AssessmentConfig } from '../assessments/assessment.util';
import { HiringReviewDto } from './dto';
import {
  canSeeHiringEvent,
  isCustom,
  normalizeScoring,
  rubric,
  rubricMax,
  sheetAnswers,
} from './hiring.util';

export interface HiringViewer {
  id: string;
  role: string;
  event_ids: string[] | null;
}

/** TypeORM's postgres `query()` returns [rows, count] for ... RETURNING. */
function rowsOf(result: any): any[] {
  return Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
    ? result[0]
    : result;
}

/** Candidates an account may be shown: consented, and not a removed registration. */
const VISIBLE = `ar.consent AND r.deleted_at IS NULL`;

/**
 * The candidates sheet: hiring answers laid out for a reviewer, plus that
 * reviewer's own decision and note per candidate, scored with the event's
 * points or with the points the reviewer set for themselves.
 *
 * It is the only thing a hiring partner account can reach, so it returns no
 * contact details (email, phone, CNIC) and nothing about the registration
 * beyond whether the person is checked in. Organizers who need those use the
 * registrations pages.
 */
@Injectable()
export class HiringService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private async q(sql: string, params: unknown[] = []) {
    return rowsOf(await this.db.query(sql, params));
  }

  private assertEvent(viewer: HiringViewer, eventId: string) {
    if (!canSeeHiringEvent(viewer, eventId)) {
      throw new ForbiddenException(
        'Your account does not have access to this event’s candidates.',
      );
    }
  }

  /** Events with a hiring block that this account may open. */
  async events(viewer: HiringViewer) {
    const rows = await this.q(
      `SELECT e.id, e.title, e.date,
              e.assessment->>'partner_name' AS partner_name,
              coalesce((e.assessment->>'enabled')::boolean, false) AS enabled,
              (SELECT count(*)::int
                 FROM assessment_responses ar
                 JOIN registrations r ON r.id = ar.registration_id
                WHERE ar.event_id = e.id AND ${VISIBLE}) AS candidates
         FROM events e
        WHERE e.assessment IS NOT NULL
        ORDER BY e.date DESC, e.title`,
    );
    return rows
      .filter((e) => e.enabled || e.candidates > 0)
      .filter((e) => canSeeHiringEvent(viewer, e.id))
      .map((e) => ({
        id: e.id,
        title: e.title,
        date: e.date,
        partner_name: e.partner_name || null,
        candidates: e.candidates,
      }));
  }

  private async eventFor(eventId: string, viewer: HiringViewer) {
    this.assertEvent(viewer, eventId);
    const [event] = await this.q(
      `SELECT id, title, date, assessment FROM events WHERE id = $1`,
      [eventId],
    );
    if (!event) throw new NotFoundException('Event not found');
    const config = event.assessment as AssessmentConfig | null;
    return { event, config, questions: config?.questions ?? [] };
  }

  async candidates(eventId: string, viewer: HiringViewer) {
    const { event, config, questions } = await this.eventFor(eventId, viewer);
    const [own] = await this.q(
      `SELECT points FROM hiring_scoring WHERE admin_id = $1 AND event_id = $2`,
      [viewer.id, eventId],
    );
    const scoring = rubric(questions, own?.points);
    const max = rubricMax(scoring);

    const rows = await this.q(
      `SELECT ar.id, ar.answers,
              a.name, a.university_org, a.linkedin, a.github,
              r.checked_in,
              hr.decision, hr.note, hr.updated_at AS reviewed_at
         FROM assessment_responses ar
         JOIN registrations r ON r.id = ar.registration_id
         JOIN attendees a ON a.id = r.attendee_id
         LEFT JOIN hiring_reviews hr
                ON hr.assessment_response_id = ar.id AND hr.admin_id = $2
        WHERE ar.event_id = $1 AND ${VISIBLE}
        ORDER BY ar.created_at ASC`,
      [eventId, viewer.id],
    );
    // Scored here, not from the stored score, so the reviewer's own points
    // apply. The sort is stable: equal scores stay in order of arrival.
    const candidates = rows
      .map((r) => {
        const answers = sheetAnswers(scoring, r.answers);
        return {
          id: r.id,
          name: r.name,
          organization: r.university_org || null,
          linkedin: r.linkedin || null,
          github: r.github || null,
          checked_in: r.checked_in === true,
          score: answers.reduce((sum, a) => sum + a.points, 0),
          max_score: max,
          answers,
          decision: r.decision ?? 'none',
          note: r.note ?? '',
          reviewed_at: r.reviewed_at ?? null,
        };
      })
      .sort((a, b) => b.score - a.score);

    return {
      event: { id: event.id, title: event.title, date: event.date },
      partner_name: config?.partner_name || null,
      max_score: max,
      // The questions with every option's points: how each score is made up.
      scoring: { custom: isCustom(scoring), questions: scoring },
      candidates,
    };
  }

  /**
   * Saves the reviewer's own points for an event, or goes back to the event's
   * scoring. Only their sheet changes: the event's points and every stored
   * score stay as they are.
   */
  async setScoring(eventId: string, viewer: HiringViewer, points: unknown) {
    const { questions } = await this.eventFor(eventId, viewer);
    const override = normalizeScoring(questions, points);
    if (override) {
      await this.q(
        `INSERT INTO hiring_scoring (admin_id, event_id, points)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (admin_id, event_id) DO UPDATE
            SET points = EXCLUDED.points, updated_at = now()`,
        [viewer.id, eventId, JSON.stringify(override)],
      );
    } else {
      await this.q(
        `DELETE FROM hiring_scoring WHERE admin_id = $1 AND event_id = $2`,
        [viewer.id, eventId],
      );
    }
    const scoring = rubric(questions, override);
    return {
      custom: isCustom(scoring),
      max_score: rubricMax(scoring),
      questions: scoring,
    };
  }

  /** Saves this reviewer's decision and/or note on one candidate. */
  async review(responseId: string, viewer: HiringViewer, dto: HiringReviewDto) {
    const [candidate] = await this.q(
      `SELECT ar.event_id
         FROM assessment_responses ar
         JOIN registrations r ON r.id = ar.registration_id
        WHERE ar.id = $1 AND ${VISIBLE}`,
      [responseId],
    );
    if (!candidate) throw new NotFoundException('Candidate not found');
    this.assertEvent(viewer, candidate.event_id);

    const noteGiven = dto.note !== undefined;
    const [saved] = await this.q(
      `INSERT INTO hiring_reviews (assessment_response_id, admin_id, decision, note)
       VALUES ($1, $2, coalesce($3::varchar, 'none'), $4::text)
       ON CONFLICT (assessment_response_id, admin_id) DO UPDATE
          SET decision = coalesce($3::varchar, hiring_reviews.decision),
              note = CASE WHEN $5::boolean THEN $4::text ELSE hiring_reviews.note END,
              updated_at = now()
       RETURNING decision, note, updated_at`,
      [
        responseId,
        viewer.id,
        dto.decision ?? null,
        noteGiven ? dto.note!.trim() || null : null,
        noteGiven,
      ],
    );
    return {
      id: responseId,
      decision: saved.decision,
      note: saved.note ?? '',
      reviewed_at: saved.updated_at,
    };
  }
}

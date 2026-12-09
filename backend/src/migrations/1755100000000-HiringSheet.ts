import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * What a reviewer keeps for themselves on the candidates sheet.
 *
 * - `hiring_reviews`: their decision and note on one candidate. The candidate
 *   is the `assessment_responses` row, which only exists when the attendee
 *   agreed to share their answers.
 * - `hiring_scoring`: their own points per answer for one event, when they
 *   weigh the answers differently from the organizers. Only the options they
 *   changed are stored; the event's own scoring is never touched.
 *
 * Both are per admin account, so a hiring partner's shortlist and scoring are
 * theirs and two reviewers at the same event do not overwrite each other.
 */
export class HiringSheet1755100000000 implements MigrationInterface {
  name = 'HiringSheet1755100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "hiring_reviews" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "assessment_response_id" uuid NOT NULL,
        "admin_id" uuid NOT NULL,
        "decision" character varying(16) NOT NULL DEFAULT 'none',
        "note" text,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_hiring_reviews" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_hiring_reviews_response_admin" UNIQUE ("assessment_response_id", "admin_id"),
        CONSTRAINT "CHK_hiring_reviews_decision" CHECK ("decision" IN ('none', 'shortlist', 'maybe', 'pass')),
        CONSTRAINT "FK_hiring_reviews_response" FOREIGN KEY ("assessment_response_id")
          REFERENCES "assessment_responses"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_hiring_reviews_admin" FOREIGN KEY ("admin_id")
          REFERENCES "admins"("id") ON DELETE CASCADE
      )
    `);
    // Each unique constraint indexes its first column; these cover the other
    // side, for the cascade when an admin account or an event is deleted.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_hiring_reviews_admin" ON "hiring_reviews" ("admin_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "hiring_scoring" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "admin_id" uuid NOT NULL,
        "event_id" uuid NOT NULL,
        "points" jsonb NOT NULL,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_hiring_scoring" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_hiring_scoring_admin_event" UNIQUE ("admin_id", "event_id"),
        CONSTRAINT "FK_hiring_scoring_admin" FOREIGN KEY ("admin_id")
          REFERENCES "admins"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_hiring_scoring_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_hiring_scoring_event" ON "hiring_scoring" ("event_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "hiring_scoring"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "hiring_reviews"`);
  }
}

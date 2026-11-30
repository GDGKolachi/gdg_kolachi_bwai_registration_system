import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Per-event registration form settings: a custom label for the motivation
 * question, a theme for the public form, and an optional hiring assessment
 * (extra opt-in questions, defined on the event). Answers go in
 * `assessment_responses`, one row per registration.
 *
 * All new event columns are nullable, so existing events keep today's form.
 */
export class EventHiringAssessment1754300000000 implements MigrationInterface {
  name = 'EventHiringAssessment1754300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "motivation_label" character varying(200)`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "form_theme" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "assessment" jsonb`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "assessment_responses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "registration_id" uuid NOT NULL,
        "event_id" uuid NOT NULL,
        "answers" jsonb NOT NULL,
        "score" integer NOT NULL DEFAULT 0,
        "max_score" integer NOT NULL DEFAULT 0,
        "consent" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_assessment_responses" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_assessment_responses_registration" UNIQUE ("registration_id"),
        CONSTRAINT "FK_assessment_responses_registration" FOREIGN KEY ("registration_id")
          REFERENCES "registrations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_assessment_responses_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_assessment_responses_event" ON "assessment_responses" ("event_id", "score")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "assessment_responses"`);
    for (const col of ['assessment', 'form_theme', 'motivation_label']) {
      await queryRunner.query(
        `ALTER TABLE "events" DROP COLUMN IF EXISTS "${col}"`,
      );
    }
  }
}

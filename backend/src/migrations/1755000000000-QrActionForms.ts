import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * QR actions of type `form`: the attendee scans the station QR and fills a
 * form (feedback, hackathon or project submission, ...).
 *
 * - `qr_actions.form` holds the definition (questions), versioned with the
 *   action like its rules.
 * - `form_responses`: one row per submission, against the attendee and their
 *   registration. Each submission is also an accepted `qr_action.scan` in
 *   `activity_log` (`activity_id`), so limits, points, prerequisites and
 *   voiding work as for any action. Answers carry the question wording they
 *   were given under.
 * - `form_response_revisions`: the previous answers whenever an attendee edits
 *   a response (forms that allow editing), so nothing is lost.
 */
export class QrActionForms1755000000000 implements MigrationInterface {
  name = 'QrActionForms1755000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "qr_actions" ADD COLUMN IF NOT EXISTS "form" jsonb`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "form_responses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "action_id" uuid NOT NULL,
        "activity_id" uuid NOT NULL,
        "event_id" uuid NOT NULL,
        "attendee_id" uuid NOT NULL,
        "registration_id" uuid NOT NULL,
        "action_version" integer NOT NULL,
        "answers" jsonb NOT NULL,
        "revision" integer NOT NULL DEFAULT 1,
        "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_form_responses" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_form_responses_activity" UNIQUE ("activity_id"),
        CONSTRAINT "FK_form_responses_action" FOREIGN KEY ("action_id")
          REFERENCES "qr_actions"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_form_responses_activity" FOREIGN KEY ("activity_id")
          REFERENCES "activity_log"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_form_responses_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_form_responses_attendee" FOREIGN KEY ("attendee_id")
          REFERENCES "attendees"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_form_responses_registration" FOREIGN KEY ("registration_id")
          REFERENCES "registrations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_form_responses_action" ON "form_responses" ("action_id", "submitted_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_form_responses_attendee" ON "form_responses" ("attendee_id", "submitted_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_form_responses_event" ON "form_responses" ("event_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "form_response_revisions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "response_id" uuid NOT NULL,
        "revision" integer NOT NULL,
        "action_version" integer NOT NULL,
        "answers" jsonb NOT NULL,
        "replaced_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_form_response_revisions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_form_response_revisions_response" FOREIGN KEY ("response_id")
          REFERENCES "form_responses"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_form_response_revisions_response" ON "form_response_revisions" ("response_id", "revision")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "form_response_revisions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "form_responses"`);
    await queryRunner.query(
      `ALTER TABLE "qr_actions" DROP COLUMN IF EXISTS "form"`,
    );
  }
}

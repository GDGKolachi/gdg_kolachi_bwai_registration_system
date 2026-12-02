import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Configurable QR actions per event (check-in, session, booth, swag, ...).
 *
 * - `qr_actions` holds the current configuration; `version` goes up on every
 *   edit, and every scan records the version it was judged under.
 * - `qr_action_history` keeps a snapshot of each create, edit and state change.
 * - Scans live in `activity_log` (kind `qr_action.scan`), which gains
 *   `action_id` and `action_version`. Hard-deleting an action is only allowed
 *   by the app while it has no activity; the cascade exists for event deletes.
 */
export class QrActions1754500000000 implements MigrationInterface {
  name = 'QrActions1754500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "qr_actions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "description" text,
        "type" character varying(32) NOT NULL,
        "state" character varying(16) NOT NULL DEFAULT 'draft',
        "rules" jsonb NOT NULL,
        "points" integer NOT NULL DEFAULT 0,
        "version" integer NOT NULL DEFAULT 1,
        "created_by" uuid,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "archived_at" TIMESTAMPTZ,
        CONSTRAINT "PK_qr_actions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_qr_actions_state" CHECK ("state" IN ('draft', 'active', 'paused', 'archived')),
        CONSTRAINT "FK_qr_actions_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_qr_actions_event_state" ON "qr_actions" ("event_id", "state")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "qr_action_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "action_id" uuid NOT NULL,
        "version" integer NOT NULL,
        "change" character varying(16) NOT NULL,
        "snapshot" jsonb NOT NULL,
        "changed_by" uuid,
        "changed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_qr_action_history" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_qr_action_history_change" CHECK ("change" IN ('created', 'edited', 'state')),
        CONSTRAINT "FK_qr_action_history_action" FOREIGN KEY ("action_id")
          REFERENCES "qr_actions"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_qr_action_history_action" ON "qr_action_history" ("action_id", "changed_at")`,
    );

    await queryRunner.query(
      `ALTER TABLE "activity_log" ADD COLUMN IF NOT EXISTS "action_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "activity_log" ADD COLUMN IF NOT EXISTS "action_version" integer`,
    );
    await queryRunner.query(`
      ALTER TABLE "activity_log" ADD CONSTRAINT "FK_activity_log_action"
        FOREIGN KEY ("action_id") REFERENCES "qr_actions"("id") ON DELETE CASCADE
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_activity_log_action" ON "activity_log" ("action_id", "registration_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_activity_log_action"`);
    await queryRunner.query(
      `ALTER TABLE "activity_log" DROP CONSTRAINT IF EXISTS "FK_activity_log_action"`,
    );
    // Dropping columns is DDL; the append-only trigger only guards row changes.
    await queryRunner.query(
      `ALTER TABLE "activity_log" DROP COLUMN IF EXISTS "action_version"`,
    );
    await queryRunner.query(
      `ALTER TABLE "activity_log" DROP COLUMN IF EXISTS "action_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "qr_action_history"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "qr_actions"`);
  }
}

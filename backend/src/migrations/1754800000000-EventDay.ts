import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Event-day content for attendees: the agenda (on the event, wall-clock
 * times in EVENT_UTC_OFFSET) and announcements organizers post during the
 * day. Announcements are soft-deleted so the record stays.
 */
export class EventDay1754800000000 implements MigrationInterface {
  name = 'EventDay1754800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "agenda" jsonb`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "event_announcements" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "event_id" uuid NOT NULL,
        "body" text NOT NULL,
        "pinned" boolean NOT NULL DEFAULT false,
        "created_by" uuid,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ,
        "deleted_at" TIMESTAMPTZ,
        CONSTRAINT "PK_event_announcements" PRIMARY KEY ("id"),
        CONSTRAINT "FK_event_announcements_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_event_announcements_event" ON "event_announcements" ("event_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "event_announcements"`);
    await queryRunner.query(
      `ALTER TABLE "events" DROP COLUMN IF EXISTS "agenda"`,
    );
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Attendee accounts and archived updates.
 *
 * - Attendees can set a password for their GDG Kolachi profile (My Event).
 *   The columns stay off the Attendee entity on purpose, so no relation load
 *   can ever serialise a hash; only MeService reads them, with raw SQL.
 *   `onboarded_at` records that the first-sign-in walkthrough was shown.
 * - Event-day announcements are archived and can be restored, rather than
 *   taken down for good: `deleted_at` becomes `archived_at`.
 */
export class AttendeeAccounts1754900000000 implements MigrationInterface {
  name = 'AttendeeAccounts1754900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attendees" ADD COLUMN IF NOT EXISTS "password_hash" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendees" ADD COLUMN IF NOT EXISTS "password_set_at" TIMESTAMPTZ`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendees" ADD COLUMN IF NOT EXISTS "onboarded_at" TIMESTAMPTZ`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'event_announcements' AND column_name = 'deleted_at') THEN
          ALTER TABLE "event_announcements" RENAME COLUMN "deleted_at" TO "archived_at";
        END IF;
      END $$`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'event_announcements' AND column_name = 'archived_at') THEN
          ALTER TABLE "event_announcements" RENAME COLUMN "archived_at" TO "deleted_at";
        END IF;
      END $$`);
    await queryRunner.query(
      `ALTER TABLE "attendees" DROP COLUMN IF EXISTS "onboarded_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendees" DROP COLUMN IF EXISTS "password_set_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attendees" DROP COLUMN IF EXISTS "password_hash"`,
    );
  }
}

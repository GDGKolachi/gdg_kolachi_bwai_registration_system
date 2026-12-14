import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * When the post-event email (feedback form + community link) last went to a
 * registration. Lets a mass send be re-run safely: people who already have
 * the email are skipped unless the organizer asks to resend.
 */
export class PostEventEmail1755300000000 implements MigrationInterface {
  name = 'PostEventEmail1755300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "post_event_email_sent_at" TIMESTAMPTZ`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "registrations" DROP COLUMN IF EXISTS "post_event_email_sent_at"`,
    );
  }
}

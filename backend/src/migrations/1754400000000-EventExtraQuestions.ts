import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Extra single-choice questions on the registration form, defined per event
 * (`events.extra_questions`) and answered by every registrant
 * (`registrations.extra_answers`). Both nullable: existing events and
 * registrations are unchanged.
 */
export class EventExtraQuestions1754400000000 implements MigrationInterface {
  name = 'EventExtraQuestions1754400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "extra_questions" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "registrations" ADD COLUMN IF NOT EXISTS "extra_answers" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "registrations" DROP COLUMN IF EXISTS "extra_answers"`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" DROP COLUMN IF EXISTS "extra_questions"`,
    );
  }
}

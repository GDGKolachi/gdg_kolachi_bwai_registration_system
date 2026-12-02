import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Access rules on admin accounts: custom permissions (null = role preset),
 * an event scope for check-in and scanning, an expiry, a note, who created
 * the account and when it last signed in. Existing accounts keep their role
 * presets, so nobody's access changes.
 */
export class AdminAccessRules1754700000000 implements MigrationInterface {
  name = 'AdminAccessRules1754700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "admins"
        ADD COLUMN IF NOT EXISTS "permissions" text[],
        ADD COLUMN IF NOT EXISTS "event_ids" uuid[],
        ADD COLUMN IF NOT EXISTS "access_expires_at" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "access_note" text,
        ADD COLUMN IF NOT EXISTS "created_by" uuid,
        ADD COLUMN IF NOT EXISTS "last_login_at" TIMESTAMPTZ
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "admins"
        DROP COLUMN IF EXISTS "last_login_at",
        DROP COLUMN IF EXISTS "created_by",
        DROP COLUMN IF EXISTS "access_note",
        DROP COLUMN IF EXISTS "access_expires_at",
        DROP COLUMN IF EXISTS "event_ids",
        DROP COLUMN IF EXISTS "permissions"
    `);
  }
}

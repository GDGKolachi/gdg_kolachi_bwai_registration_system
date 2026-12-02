import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Organizer-side data for attendee profiles. Kept out of `activity_log` on
 * purpose: that log is the attendee's own history (and will be shown to
 * them), while notes, pool decisions and view audits are organizers' records.
 *
 * - `talent_pools`: ambassador, volunteer, speaker, ... (seeded below).
 * - `pool_memberships`: one current state per attendee per pool.
 * - `pool_membership_history`: every decision, always with a reason.
 * - `attendee_notes`: organizer notes, optionally about one event.
 * - `profile_views`: who opened which profile, for super admins to audit.
 */
export class AttendeeProfiles1754600000000 implements MigrationInterface {
  name = 'AttendeeProfiles1754600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "talent_pools" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(80) NOT NULL,
        "description" text,
        "created_by" uuid,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "archived_at" TIMESTAMPTZ,
        CONSTRAINT "PK_talent_pools" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_talent_pools_name" UNIQUE ("name")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pool_memberships" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "pool_id" uuid NOT NULL,
        "attendee_id" uuid NOT NULL,
        "state" character varying(16) NOT NULL,
        "reason" text NOT NULL,
        "decided_by" uuid,
        "decided_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pool_memberships" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_pool_memberships_pool_attendee" UNIQUE ("pool_id", "attendee_id"),
        CONSTRAINT "CHK_pool_memberships_state" CHECK ("state" IN ('candidate', 'active', 'left')),
        CONSTRAINT "FK_pool_memberships_pool" FOREIGN KEY ("pool_id")
          REFERENCES "talent_pools"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_pool_memberships_attendee" FOREIGN KEY ("attendee_id")
          REFERENCES "attendees"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_pool_memberships_attendee" ON "pool_memberships" ("attendee_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pool_membership_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "pool_id" uuid NOT NULL,
        "attendee_id" uuid NOT NULL,
        "from_state" character varying(16),
        "to_state" character varying(16) NOT NULL,
        "reason" text NOT NULL,
        "decided_by" uuid,
        "decided_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pool_membership_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_pool_membership_history_pool" FOREIGN KEY ("pool_id")
          REFERENCES "talent_pools"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_pool_membership_history_attendee" FOREIGN KEY ("attendee_id")
          REFERENCES "attendees"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_pool_membership_history_attendee" ON "pool_membership_history" ("attendee_id", "decided_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "attendee_notes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "attendee_id" uuid NOT NULL,
        "event_id" uuid,
        "author_id" uuid,
        "body" text NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_attendee_notes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_attendee_notes_attendee" FOREIGN KEY ("attendee_id")
          REFERENCES "attendees"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_attendee_notes_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_attendee_notes_attendee" ON "attendee_notes" ("attendee_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "profile_views" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "admin_id" uuid,
        "attendee_id" uuid NOT NULL,
        "viewed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_profile_views" PRIMARY KEY ("id"),
        CONSTRAINT "FK_profile_views_attendee" FOREIGN KEY ("attendee_id")
          REFERENCES "attendees"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_profile_views_attendee" ON "profile_views" ("attendee_id", "viewed_at")`,
    );

    await queryRunner.query(`
      INSERT INTO "talent_pools" ("name", "description") VALUES
        ('Brand ambassador', 'Represents GDG Kolachi on campus and online.'),
        ('Volunteer', 'Helps run events: desk, check-in, logistics.'),
        ('Speaker', 'Could speak or run a session at a future event.'),
        ('Hackathon pre-shortlist', 'Strong candidate for the next hackathon.')
      ON CONFLICT ("name") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'profile_views',
      'attendee_notes',
      'pool_membership_history',
      'pool_memberships',
      'talent_pools',
    ]) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}

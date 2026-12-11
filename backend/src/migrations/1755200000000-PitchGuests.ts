import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A one-off entrance list for DevFest Karachi 2026: teams shortlisted at the
 * Road to DevFest buildathons to pitch at DevFest, who were never added to the
 * DevFest registrations. Entrance volunteers tick them off by name or CNIC.
 *
 * Standalone on purpose: it touches no attendee, registration or check-in
 * row. Organizers fill it by pasting the sheet on /admin/pitch-guests; the
 * names and CNICs never go into the repository.
 */
export class PitchGuests1755200000000 implements MigrationInterface {
  name = 'PitchGuests1755200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pitch_guests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "position" integer NOT NULL DEFAULT 0,
        "team" character varying(200),
        "name" character varying(200) NOT NULL,
        "cnic" character varying(32),
        "note" character varying(300),
        "arrived_at" TIMESTAMPTZ,
        "arrived_by" uuid,
        "arrived_by_name" character varying(200),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pitch_guests" PRIMARY KEY ("id"),
        CONSTRAINT "FK_pitch_guests_arrived_by" FOREIGN KEY ("arrived_by")
          REFERENCES "admins"("id") ON DELETE SET NULL
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "pitch_guests"`);
  }
}

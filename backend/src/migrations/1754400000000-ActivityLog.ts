import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Append-only history of what each attendee did, per event (`activity_log`).
 * Feeds the attendee profile, which groups entries by event.
 *
 * - UPDATE is always rejected, and so is a direct DELETE. A row only goes when
 *   its attendee, event or registration is hard-deleted (FK cascade), which
 *   the app never does but tests and manual clean-ups do.
 * - The backfill turns history already in other tables into entries. Each row
 *   carries a `dedupe_key`, so running it again inserts nothing new.
 */
const UUID_RE = `'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'`;

export const ACTIVITY_BACKFILL_STATEMENTS: string[] = [
  // Every registration, deleted ones included: it is still history.
  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'registration.created', 'accepted', 'attendee', 'backfill',
          jsonb_build_object('registration_mode', r.registration_mode, 'is_captain', r.is_captain,
                             'via_exception', COALESCE(r.motivation LIKE 'Exception approved:%', false)),
          r.registered_at, 'backfill:registration.created:' || r.id
     FROM registrations r
   ON CONFLICT (dedupe_key) DO NOTHING`,

  // Status changes were never recorded, so keep the state as it stood when the log began.
  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'registration.status_at_backfill', 'info', 'system', 'backfill',
          jsonb_build_object('status', r.status, 'acknowledged', r.acknowledged,
                             'acknowledgement_expired', r.acknowledgement_expired,
                             'checked_in', r.checked_in, 'time_known', false),
          r.registered_at, 'backfill:registration.status_at_backfill:' || r.id
     FROM registrations r
   ON CONFLICT (dedupe_key) DO NOTHING`,

  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'checkin.checked_in', 'accepted', 'system', 'backfill',
          jsonb_build_object('method', cr.source, 'time_known', r.checked_in_at IS NOT NULL),
          COALESCE(r.checked_in_at, r.registered_at), 'backfill:checkin.checked_in:' || r.id
     FROM registrations r
     LEFT JOIN credit_redemptions cr ON cr.registration_id = r.id
    WHERE r.checked_in = true OR r.checked_in_at IS NOT NULL
   ON CONFLICT (dedupe_key) DO NOTHING`,

  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, actor_id, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'registration.deleted', 'accepted',
          CASE WHEN r.deleted_by IS NULL THEN 'system' ELSE 'admin' END, r.deleted_by, 'backfill',
          '{}'::jsonb, r.deleted_at, 'backfill:registration.deleted:' || r.id
     FROM registrations r
    WHERE r.deleted_at IS NOT NULL
   ON CONFLICT (dedupe_key) DO NOTHING`,

  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'team.assigned', 'accepted', 'system', 'backfill',
          jsonb_build_object('team_id', t.id, 'team_number', t.team_number, 'team_name', t.name,
                             'is_anchor', tm.is_anchor, 'assigned_by', tm.assigned_by),
          tm.assigned_at, 'backfill:team.assigned:' || tm.id
     FROM team_members tm
     JOIN teams t ON t.id = tm.team_id
     JOIN registrations r ON r.id = tm.registration_id
   ON CONFLICT (dedupe_key) DO NOTHING`,

  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'assessment.submitted', 'accepted', 'attendee', 'backfill',
          jsonb_build_object('score', ar.score, 'max_score', ar.max_score),
          ar.created_at, 'backfill:assessment.submitted:' || ar.id
     FROM assessment_responses ar
     JOIN registrations r ON r.id = ar.registration_id
   ON CONFLICT (dedupe_key) DO NOTHING`,

  `INSERT INTO activity_log (attendee_id, event_id, registration_id, kind, result, actor_type, actor_id, source, metadata, occurred_at, dedupe_key)
   SELECT r.attendee_id, r.event_id, r.id, 'credits.redeemed', 'accepted',
          CASE WHEN cr.redeemed_by_admin_id IS NULL THEN 'attendee' ELSE 'admin' END,
          cr.redeemed_by_admin_id, 'backfill',
          jsonb_build_object('via', cr.redeemed_via),
          cr.redeemed_at, 'backfill:credits.redeemed:' || cr.id
     FROM credit_redemptions cr
     JOIN registrations r ON r.id = cr.registration_id
    WHERE cr.redeemed_at IS NOT NULL
   ON CONFLICT (dedupe_key) DO NOTHING`,

  `INSERT INTO activity_log (attendee_id, event_id, kind, result, actor_type, source, metadata, occurred_at, dedupe_key)
   SELECT ex.attendee_id, ex.requested_event_id, 'exception.submitted', 'accepted', 'attendee', 'backfill',
          jsonb_build_object('exception_id', ex.id, 'reason', ex.reason),
          ex.created_at, 'backfill:exception.submitted:' || ex.id
     FROM exception_requests ex
   ON CONFLICT (dedupe_key) DO NOTHING`,

  // reviewed_by is a varchar column; only a well-formed uuid becomes actor_id.
  `INSERT INTO activity_log (attendee_id, event_id, kind, result, actor_type, actor_id, source, metadata, occurred_at, dedupe_key)
   SELECT ex.attendee_id, ex.requested_event_id, 'exception.' || ex.status, 'accepted', 'admin',
          CASE WHEN ex.reviewed_by ~ ${UUID_RE} THEN ex.reviewed_by::uuid END, 'backfill',
          jsonb_build_object('exception_id', ex.id),
          COALESCE(ex.reviewed_at, ex.created_at), 'backfill:exception.reviewed:' || ex.id
     FROM exception_requests ex
    WHERE ex.status IN ('approved', 'rejected')
   ON CONFLICT (dedupe_key) DO NOTHING`,
];

export class ActivityLog1754400000000 implements MigrationInterface {
  name = 'ActivityLog1754400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "activity_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "occurred_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "recorded_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "attendee_id" uuid NOT NULL,
        "event_id" uuid,
        "registration_id" uuid,
        "kind" character varying(64) NOT NULL,
        "result" character varying(16) NOT NULL DEFAULT 'accepted',
        "reason" text,
        "actor_type" character varying(16) NOT NULL,
        "actor_id" uuid,
        "source" character varying(32) NOT NULL,
        "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "reverses_id" uuid,
        "dedupe_key" character varying(200),
        CONSTRAINT "PK_activity_log" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_activity_log_dedupe_key" UNIQUE ("dedupe_key"),
        CONSTRAINT "CHK_activity_log_result" CHECK ("result" IN ('accepted', 'rejected', 'duplicate', 'info')),
        CONSTRAINT "CHK_activity_log_actor_type" CHECK ("actor_type" IN ('attendee', 'admin', 'system')),
        CONSTRAINT "FK_activity_log_attendee" FOREIGN KEY ("attendee_id")
          REFERENCES "attendees"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_activity_log_event" FOREIGN KEY ("event_id")
          REFERENCES "events"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_activity_log_registration" FOREIGN KEY ("registration_id")
          REFERENCES "registrations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_activity_log_reverses" FOREIGN KEY ("reverses_id")
          REFERENCES "activity_log"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_activity_log_attendee" ON "activity_log" ("attendee_id", "occurred_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_activity_log_event_kind" ON "activity_log" ("event_id", "kind")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_activity_log_registration" ON "activity_log" ("registration_id")`,
    );

    // A cascaded delete runs inside the FK's own trigger, so it arrives here at
    // depth 2; a DELETE statement against the table arrives at depth 1.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION activity_log_append_only() RETURNS trigger AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
          RETURN OLD;
        END IF;
        RAISE EXCEPTION 'activity_log is append-only: % is not allowed', TG_OP;
      END
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS "TRG_activity_log_append_only" ON "activity_log"`,
    );
    await queryRunner.query(`
      CREATE TRIGGER "TRG_activity_log_append_only"
        BEFORE UPDATE OR DELETE ON "activity_log"
        FOR EACH ROW EXECUTE FUNCTION activity_log_append_only()
    `);

    for (const sql of ACTIVITY_BACKFILL_STATEMENTS) {
      await queryRunner.query(sql);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "activity_log"`);
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS activity_log_append_only()`,
    );
  }
}

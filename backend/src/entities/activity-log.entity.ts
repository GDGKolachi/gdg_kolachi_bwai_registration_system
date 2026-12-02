import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One thing an attendee did, or that was done to their registration.
 * Append-only: a database trigger rejects UPDATE and direct DELETE (rows go
 * only when their attendee, event or registration is hard-deleted).
 * Corrections are new rows pointing at the original through `reverses_id`.
 *
 * Written through ActivityService with raw SQL; this entity exists for reads.
 */
@Entity('activity_log')
export class ActivityLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'timestamptz' })
  occurred_at: Date;

  @Column({ type: 'timestamptz' })
  recorded_at: Date;

  @Column({ type: 'uuid' })
  attendee_id: string;

  @Column({ type: 'uuid', nullable: true })
  event_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  registration_id: string | null;

  @Column({ type: 'varchar', length: 64 })
  kind: string;

  @Column({ type: 'varchar', length: 16 })
  result: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 16 })
  actor_type: string;

  @Column({ type: 'uuid', nullable: true })
  actor_id: string | null;

  @Column({ type: 'varchar', length: 32 })
  source: string;

  @Column({ type: 'jsonb' })
  metadata: Record<string, unknown>;

  @Column({ type: 'uuid', nullable: true })
  reverses_id: string | null;

  /** Set on QR action scans (`qr_action.scan`, `qr_action.voided`). */
  @Column({ type: 'uuid', nullable: true })
  action_id: string | null;

  @Column({ type: 'integer', nullable: true })
  action_version: number | null;

  /** Set by the backfill so re-running it never duplicates rows. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  dedupe_key: string | null;
}

import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { QrActionRules } from '../qr-actions/qr-actions.constants';

/** Something attendees do at an event that a QR scan records. */
@Entity('qr_actions')
export class QrAction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  event_id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 32 })
  type: string;

  @Column({ type: 'varchar', length: 16, default: 'draft' })
  state: string;

  @Column({ type: 'jsonb' })
  rules: QrActionRules;

  @Column({ type: 'integer', default: 0 })
  points: number;

  @Column({ type: 'integer', default: 1 })
  version: number;

  @Column({ type: 'uuid', nullable: true })
  created_by: string | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  created_at: Date;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  updated_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  archived_at: Date | null;
}

import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Registration } from './registration.entity';
import { Event } from './event.entity';

/**
 * One row per registration that opted in to the event's hiring assessment
 * (`events.assessment`). A row only exists when the attendee consented to
 * sharing their answers, so every row here may be shown to the hiring partner.
 */
@Entity('assessment_responses')
export class AssessmentResponse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', unique: true })
  registration_id: string;

  @Column({ type: 'uuid' })
  event_id: string;

  /** question id -> answer text (the option label for choice questions). */
  @Column({ type: 'jsonb' })
  answers: Record<string, string>;

  @Column({ type: 'int', default: 0 })
  score: number;

  @Column({ type: 'int', default: 0 })
  max_score: number;

  @Column({ type: 'boolean', default: false })
  consent: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @ManyToOne(() => Registration, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'registration_id' })
  registration: Registration;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event: Event;
}

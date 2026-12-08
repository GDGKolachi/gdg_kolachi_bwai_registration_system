import type { AgendaItem } from '../event-day/agenda.util';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
  OneToOne,
} from 'typeorm';
import { Registration } from './registration.entity';
import { EventType } from './event-type.entity';
import { Team } from './team.entity';
import { TeamFormationConfig } from './team-formation-config.entity';
import type { AssessmentConfig, ExtraQuestion } from '../assessments/assessment.util';

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  event_type_id: string;

  @Column()
  title: string;

  @Column('text')
  description: string;

  @Column()
  date: string;

  @Column()
  time: string;

  @Column()
  venue: string;

  @Column({ type: 'int' })
  max_capacity: number;

  @Column({ nullable: true })
  map_location: string;

  @Column({ type: 'jsonb', nullable: true, default: [] })
  speakers: { name: string; role: string; photo_url?: string }[];

  @Column({ type: 'text', nullable: true })
  special_instructions: string;

  @Column({ default: 'upcoming' })
  status: string;

  @Column({ type: 'boolean', default: true })
  allow_exceptions: boolean;

  @Column({ type: 'boolean', default: false })
  is_online: boolean;

  /**
   * Hackathon only. Off (default): attendees go straight to the individual
   * form. On: they choose between registering alone or as a team.
   */
  @Column({ type: 'boolean', default: false })
  allow_team_registration: boolean;

  @Column({ type: 'jsonb', nullable: true })
  tracks: string[] | null;

  @Column({ type: 'jsonb', nullable: true })
  slots: string[] | null;

  @Column({ type: 'timestamp', nullable: true })
  acknowledgement_deadline: Date | null;

  @Column({ type: 'boolean', default: false })
  acknowledgement_locked: boolean;

  /** Google Cloud credits email (docs/cloud-credits.md). Nothing is sent unless enabled. */
  @Column({ type: 'boolean', default: false })
  credits_enabled: boolean;

  @Column({ type: 'varchar', nullable: true })
  credits_claim_url: string | null;

  @Column({ type: 'varchar', nullable: true })
  credits_video_url: string | null;

  /** Online events: join link and free-text details (meeting ID, passcode, agenda). Never served publicly. */
  @Column({ type: 'varchar', nullable: true })
  meeting_url: string | null;

  @Column({ type: 'text', nullable: true })
  meeting_details: string | null;

  /** Automatic "starting soon" email, sent once, meeting_reminder_minutes before the start. */
  @Column({ type: 'boolean', default: false })
  meeting_reminder_enabled: boolean;

  @Column({ type: 'int', default: 30 })
  meeting_reminder_minutes: number;

  @Column({ type: 'timestamptz', nullable: true })
  meeting_reminder_sent_at: Date | null;

  @Column({ type: 'int', default: 0 })
  meeting_reminder_sent_count: number;

  /** Email theme for this event's emails; null uses the global setting. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  email_theme: string | null;

  /** Replaces the default "Why do you want to attend…" label on the public form. null = the event type's default. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  motivation_label: string | null;

  /** Theme of the public event and registration pages; null = the default light look. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  form_theme: string | null;

  /**
   * Optional hiring assessment shown on the registration form. Holds the
   * scoring points, so the public endpoints only return publicAssessment().
   */
  @Column({ type: 'jsonb', nullable: true })
  assessment: AssessmentConfig | null;

  /** Event-day schedule shown to attendees (event-day/agenda.util.ts). */
  @Column({ type: 'jsonb', nullable: true })
  agenda: AgendaItem[] | null;

  /**
   * Extra single-choice questions shown to everyone on the registration form,
   * right after the motivation question. Answers go in registrations.extra_answers.
   */
  @Column({ type: 'jsonb', nullable: true })
  extra_questions: ExtraQuestion[] | null;

  @CreateDateColumn()
  created_at: Date;

  @ManyToOne(() => EventType)
  @JoinColumn({ name: 'event_type_id' })
  event_type: EventType;

  @OneToMany(() => Registration, (r) => r.event)
  registrations: Registration[];

  @OneToMany(() => Team, (t) => t.event)
  teams: Team[];

  @OneToOne(() => TeamFormationConfig, (c) => c.event)
  team_formation_config: TeamFormationConfig;
}

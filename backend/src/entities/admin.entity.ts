import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('admins')
export class Admin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column()
  password_hash: string;

  @Column()
  name: string;

  /** 'super_admin' | 'organizer' | 'volunteer' | 'mentor' — see AdminRole. */
  @Column({ default: 'organizer' })
  role: string;

  /** Custom permissions; null means the role's preset (common/permissions.ts). */
  @Column('text', { array: true, nullable: true })
  permissions: string[] | null;

  /** Events this account may check people in and scan for; null means all. */
  @Column('uuid', { array: true, nullable: true })
  event_ids: string[] | null;

  /** After this the account cannot sign in and its sessions stop working. */
  @Column({ type: 'timestamptz', nullable: true })
  access_expires_at: Date | null;

  /** Why they have access, e.g. "Mentor, tables 3 and 4". */
  @Column({ type: 'text', nullable: true })
  access_note: string | null;

  @Column({ type: 'uuid', nullable: true })
  created_by: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  last_login_at: Date | null;

  @CreateDateColumn()
  created_at: Date;
}

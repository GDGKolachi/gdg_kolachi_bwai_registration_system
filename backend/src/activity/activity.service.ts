import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  ActivityInput,
  AttendeeActivity,
  SqlStatement,
  insertForAttendee,
  insertForRegistrations,
} from './activity.util';

/**
 * Writes to the append-only `activity_log`.
 *
 * Every method is best-effort and NEVER throws: it is called after the real
 * write (registration, check-in, status change) has been saved, and a logging
 * failure must not fail or undo that action. Failures are logged at error
 * level so they show up in the backend logs.
 */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(private readonly dataSource: DataSource) {}

  /** One entry for an attendee whose id is already known. */
  async record(entry: AttendeeActivity): Promise<void> {
    await this.run(() => insertForAttendee(entry), entry.kind);
  }

  /** One entry for a single registration; attendee and event are looked up. */
  async recordForRegistration(
    registrationId: string,
    input: ActivityInput,
  ): Promise<void> {
    await this.recordForRegistrations([registrationId], input);
  }

  /** The same entry for each registration, in one statement. */
  async recordForRegistrations(
    registrationIds: string[],
    input: ActivityInput,
  ): Promise<void> {
    const ids = registrationIds.filter(Boolean);
    if (ids.length === 0) return;
    await this.run(() => insertForRegistrations(ids, input), input.kind);
  }

  /** Builds inside the try too: an invalid entry is logged, never thrown. */
  private async run(build: () => SqlStatement, kind: string): Promise<void> {
    try {
      const stmt = build();
      await this.dataSource.query(stmt.sql, stmt.params);
    } catch (err) {
      this.logger.error(
        `Could not record activity "${kind}": ${(err as Error).message}`,
      );
    }
  }
}

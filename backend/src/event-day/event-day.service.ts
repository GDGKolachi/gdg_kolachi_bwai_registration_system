/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return -- raw SQL rows */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { utcOffset } from '../online/online.util';
import { AgendaItem, normalizeAgenda, withTimes } from './agenda.util';

export const MAX_ANNOUNCEMENT_LENGTH = 1000;
/** How many announcements an attendee's page carries per event. */
const PUBLIC_ANNOUNCEMENTS = 30;

/** TypeORM's postgres `query()` returns [rows, count] for UPDATE ... RETURNING. */
function firstRow(result: any): any {
  const rows =
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
      ? result[0]
      : result;
  return rows?.[0] ?? null;
}

/** The agenda and live announcements attendees see on event day. */
@Injectable()
export class EventDayService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private async event(id: string) {
    const [row] = await this.db.query(
      `SELECT id, title, date, agenda FROM events WHERE id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Event not found');
    return row;
  }

  async agenda(eventId: string) {
    const e = await this.event(eventId);
    const items: AgendaItem[] = e.agenda ?? [];
    return {
      event_id: e.id,
      date: e.date,
      offset: utcOffset(),
      items: withTimes(items, e.date, utcOffset()),
    };
  }

  async setAgenda(eventId: string, input: unknown) {
    await this.event(eventId);
    const items = normalizeAgenda(input);
    await this.db.query(`UPDATE events SET agenda = $2::jsonb WHERE id = $1`, [
      eventId,
      items.length ? JSON.stringify(items) : null,
    ]);
    return this.agenda(eventId);
  }

  async announcements(eventId: string) {
    await this.event(eventId);
    return this.db.query(
      `SELECT n.id, n.body, n.pinned, n.created_at, n.updated_at, n.archived_at,
              ad.name AS author_name
         FROM event_announcements n LEFT JOIN admins ad ON ad.id = n.created_by
        WHERE n.event_id = $1
        ORDER BY n.archived_at IS NOT NULL, n.pinned DESC, n.created_at DESC`,
      [eventId],
    );
  }

  private body(text: unknown) {
    const body = typeof text === 'string' ? text.trim() : '';
    if (body.length < 2)
      throw new BadRequestException('Write the announcement');
    if (body.length > MAX_ANNOUNCEMENT_LENGTH) {
      throw new BadRequestException(
        `Keep it under ${MAX_ANNOUNCEMENT_LENGTH} characters`,
      );
    }
    return body;
  }

  async announce(
    eventId: string,
    data: { body: string; pinned?: boolean },
    adminId: string,
  ) {
    await this.event(eventId);
    const [row] = await this.db.query(
      `INSERT INTO event_announcements (event_id, body, pinned, created_by)
       VALUES ($1, $2, $3, $4) RETURNING id, body, pinned, created_at`,
      [eventId, this.body(data.body), data.pinned === true, adminId],
    );
    return row;
  }

  async updateAnnouncement(
    id: string,
    data: { body?: string; pinned?: boolean },
  ) {
    const sets: string[] = [];
    const params: unknown[] = [id];
    if (data.body !== undefined) {
      params.push(this.body(data.body));
      sets.push(`body = $${params.length}`);
    }
    if (data.pinned !== undefined) {
      params.push(data.pinned === true);
      sets.push(`pinned = $${params.length}`);
    }
    if (!sets.length) throw new BadRequestException('Nothing to change');
    const row = firstRow(
      await this.db.query(
        `UPDATE event_announcements SET ${sets.join(', ')}, updated_at = now()
          WHERE id = $1 AND archived_at IS NULL
          RETURNING id, body, pinned, created_at, updated_at, archived_at`,
        params,
      ),
    );
    if (!row)
      throw new NotFoundException(
        'Announcement not found, or archived. Restore it to edit it.',
      );
    return row;
  }

  /**
   * Archive: attendees stop seeing it, organizers keep it and can restore it.
   * Updates are never destroyed.
   */
  async archiveAnnouncement(id: string) {
    return this.setArchived(id, true);
  }

  /** Brings an archived update back to attendees' pages. */
  async restoreAnnouncement(id: string) {
    return this.setArchived(id, false);
  }

  private async setArchived(id: string, archived: boolean) {
    const row = firstRow(
      await this.db.query(
        `UPDATE event_announcements
            SET archived_at = CASE WHEN $2 THEN now() ELSE NULL END
          WHERE id = $1 AND (archived_at IS NULL) = $2
          RETURNING id, body, pinned, created_at, updated_at, archived_at`,
        [id, archived],
      ),
    );
    if (row) return row;
    const [exists] = await this.db.query(
      `SELECT archived_at FROM event_announcements WHERE id = $1`,
      [id],
    );
    if (!exists) throw new NotFoundException('Announcement not found');
    throw new BadRequestException(
      archived
        ? 'This update is already archived'
        : 'This update is not archived',
    );
  }

  /** Agenda and announcements for the attendee page, keyed by event id. */
  async forAttendee(eventIds: string[]) {
    const out = new Map<
      string,
      { agenda: ReturnType<typeof withTimes>; announcements: any[] }
    >();
    if (!eventIds.length) return out;
    const events = await this.db.query(
      `SELECT id, date, agenda FROM events WHERE id = ANY($1::uuid[])`,
      [eventIds],
    );
    const notes = await this.db.query(
      `SELECT * FROM (
         SELECT n.id, n.event_id, n.body, n.pinned, n.created_at, n.updated_at,
                row_number() OVER (PARTITION BY n.event_id ORDER BY n.pinned DESC, n.created_at DESC) AS rn
           FROM event_announcements n
          WHERE n.event_id = ANY($1::uuid[]) AND n.archived_at IS NULL
       ) x WHERE rn <= $2 ORDER BY pinned DESC, created_at DESC`,
      [eventIds, PUBLIC_ANNOUNCEMENTS],
    );
    for (const e of events) {
      out.set(e.id, {
        agenda: withTimes(e.agenda, e.date, utcOffset()),
        // No author names: attendees see what was said, not who typed it.
        announcements: notes
          .filter((n) => n.event_id === e.id)
          .map((n) => ({
            id: n.id,
            body: n.body,
            pinned: n.pinned,
            at: n.created_at,
            edited: !!n.updated_at,
          })),
      });
    }
    return out;
  }
}

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- raw SQL rows */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  MAX_PITCH_GUESTS,
  cnicDigits,
  parseGuestList,
} from './pitch-guests.util';

export interface PitchGuestActor {
  id: string;
  name: string;
}

/** TypeORM's postgres `query()` returns [rows, count] for UPDATE ... RETURNING. */
function rowsOf(result: any): any[] {
  return Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
    ? result[0]
    : result;
}

const COLUMNS = `id, team, name, cnic, note, arrived_at, arrived_by_name`;

/** The DevFest pitch-team entrance list (see the PitchGuests migration). */
@Injectable()
export class PitchGuestsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  list() {
    return this.db.query(
      `SELECT ${COLUMNS} FROM pitch_guests ORDER BY position, name`,
    );
  }

  /** Idempotent: a second tick keeps the first time and who did it. */
  async arrive(id: string, actor: PitchGuestActor) {
    const updated = rowsOf(
      await this.db.query(
        `UPDATE pitch_guests
            SET arrived_at = now(), arrived_by = $2, arrived_by_name = $3
          WHERE id = $1 AND arrived_at IS NULL
          RETURNING ${COLUMNS}`,
        [id, actor.id, actor.name],
      ),
    );
    if (updated.length) return { guest: updated[0], already: false };
    return { guest: await this.find(id), already: true };
  }

  async undo(id: string) {
    const updated = rowsOf(
      await this.db.query(
        `UPDATE pitch_guests
            SET arrived_at = NULL, arrived_by = NULL, arrived_by_name = NULL
          WHERE id = $1
          RETURNING ${COLUMNS}`,
        [id],
      ),
    );
    if (!updated.length) throw new NotFoundException('Guest not found.');
    return { guest: updated[0] };
  }

  /**
   * Replaces the whole list with the pasted rows. Refused once anyone has
   * been ticked, so arrivals are never lost. Each guest gets a note with the
   * buildathon they attended, matched on CNIC against hackathon registrations
   * (read only).
   */
  async replace(text: string) {
    const guests = parseGuestList(text ?? '');
    if (!guests.length)
      throw new BadRequestException('No names found in the pasted text.');
    if (guests.length > MAX_PITCH_GUESTS) {
      throw new BadRequestException(`At most ${MAX_PITCH_GUESTS} people.`);
    }
    const notes = await this.buildathonNotes(
      guests.map((g) => cnicDigits(g.cnic)),
    );
    return this.db.transaction(async (trx) => {
      const [{ arrived }] = await trx.query(
        `SELECT count(*)::int AS arrived FROM pitch_guests WHERE arrived_at IS NOT NULL`,
      );
      if (arrived > 0) {
        throw new ConflictException(
          `${arrived} ${arrived === 1 ? 'person has' : 'people have'} already arrived, so the list can no longer be replaced.`,
        );
      }
      await trx.query(`DELETE FROM pitch_guests`);
      for (const [i, g] of guests.entries()) {
        await trx.query(
          `INSERT INTO pitch_guests (position, team, name, cnic, note) VALUES ($1, $2, $3, $4, $5)`,
          [i, g.team, g.name, g.cnic, notes.get(cnicDigits(g.cnic)) ?? null],
        );
      }
      return { count: guests.length };
    });
  }

  private async find(id: string) {
    const rows = await this.db.query(
      `SELECT ${COLUMNS} FROM pitch_guests WHERE id = $1`,
      [id],
    );
    if (!rows.length) throw new NotFoundException('Guest not found.');
    return rows[0];
  }

  /** CNIC digits -> "Attended Buildathon 01, Buildathon 02". */
  private async buildathonNotes(
    digits: string[],
  ): Promise<Map<string, string>> {
    const wanted = [...new Set(digits.filter(Boolean))];
    const notes = new Map<string, string>();
    if (!wanted.length) return notes;
    const rows = await this.db.query(
      `SELECT regexp_replace(a.cnic, '\\D', '', 'g') AS digits,
              string_agg(DISTINCT e.title, ', ') AS events
         FROM registrations r
         JOIN attendees a ON a.id = r.attendee_id
         JOIN events e ON e.id = r.event_id
         JOIN event_types t ON t.id = e.event_type_id
        WHERE t.slug = 'hackathon'
          AND r.checked_in
          AND r.deleted_at IS NULL
          AND regexp_replace(a.cnic, '\\D', '', 'g') = ANY($1)
        GROUP BY 1`,
      [wanted],
    );
    for (const r of rows) {
      const short = String(r.events).replace(
        /Road to DevFest Karachi 2026 - /g,
        '',
      );
      notes.set(r.digits, `Attended ${short}`.slice(0, 300));
    }
    return notes;
  }
}

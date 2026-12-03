/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- raw SQL rows */
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as QRCode from 'qrcode';
import { EmailService } from '../email/email.service';
import { QrActionsService } from '../qr-actions/qr-actions.service';
import { EventDayService } from '../event-day/event-day.service';
import { joinUrl, utcOffset } from '../online/online.util';
import {
  SEATED_STATUSES,
  deriveOutcome,
  todayInEventZone,
} from '../profiles/profiles.util';
import {
  MY_EVENT_LINK_DAYS,
  myEventUrl,
  stationCodeFrom,
  stationUrl,
  toPublicEntry,
  verifyAttendeeToken,
  verifyStationCode,
} from './me.util';

export const LINK_REQUEST_MESSAGE =
  'If that email is registered with us, your link is on its way. Check your inbox and spam folder in a minute or two.';

/** One email per address per this window, whatever the request rate. */
const LINK_COOLDOWN_MS = 10 * 60_000;

/** TypeORM's postgres `query()` returns [rows, count] for UPDATE ... RETURNING. */
function rowsOf(result: any): any[] {
  return Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
    ? result[0]
    : result;
}

@Injectable()
export class MeService {
  private readonly logger = new Logger(MeService.name);
  private readonly lastLinkSent = new Map<string, number>();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly email: EmailService,
    private readonly qrActions: QrActionsService,
    private readonly eventDay: EventDayService,
  ) {}

  private async q(sql: string, params: unknown[] = []) {
    return rowsOf(await this.db.query(sql, params));
  }

  private attendeeFrom(token: string): string {
    const id = verifyAttendeeToken(token);
    if (!id) {
      throw new NotFoundException(
        'This link is not valid or has expired. Ask for a new one below.',
      );
    }
    return id;
  }

  /**
   * The attendee's own page: entry passes for upcoming events and their
   * history at every event, limited to what toPublicEntry allows.
   */
  async view(token: string) {
    const attendeeId = this.attendeeFrom(token);
    const [attendee] = await this.q(
      `SELECT id, name FROM attendees WHERE id = $1`,
      [attendeeId],
    );
    if (!attendee) throw new NotFoundException('This link is not valid.');

    const today = todayInEventZone();
    const registrations = await this.q(
      `SELECT r.id, r.event_id, r.status, r.checked_in, r.deleted_at, r.acknowledgement_expired,
              e.title, e.date, e.time, e.venue, e.is_online, et.name AS type,
              t.team_number, t.name AS team_name
         FROM registrations r
         JOIN events e ON e.id = r.event_id
         LEFT JOIN event_types et ON et.id = e.event_type_id
         LEFT JOIN team_members tm ON tm.registration_id = r.id
         LEFT JOIN teams t ON t.id = tm.team_id
        WHERE r.attendee_id = $1 AND r.deleted_at IS NULL
        ORDER BY e.date DESC, r.registered_at DESC`,
      [attendeeId],
    );
    const activity = await this.q(
      `SELECT l.event_id, l.kind, l.result, l.occurred_at, l.metadata, l.action_id,
              qa.name AS action_name,
              EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = l.id) AS voided
         FROM activity_log l
         LEFT JOIN qr_actions qa ON qa.id = l.action_id
        WHERE l.attendee_id = $1
        ORDER BY l.occurred_at, l.recorded_at`,
      [attendeeId],
    );

    let totalPoints = 0;
    let totalActivities = 0;
    const events = await Promise.all(
      registrations.map(async (r) => {
        const rows = activity.filter((a) => a.event_id === r.event_id);
        const outcome = deriveOutcome(r, r.date, today);
        const seated =
          SEATED_STATUSES.includes(r.status) && !r.acknowledgement_expired;
        const upcoming = seated && !r.checked_in && r.date >= today;

        const done = new Map<
          string,
          { name: string; count: number; points: number }
        >();
        for (const a of rows) {
          if (
            a.kind !== 'qr_action.scan' ||
            a.result !== 'accepted' ||
            a.voided
          )
            continue;
          const cur = done.get(a.action_id) ?? {
            name: a.action_name ?? a.metadata?.action_name ?? 'Activity',
            count: 0,
            points: 0,
          };
          cur.count += 1;
          cur.points += Number(a.metadata?.points) || 0;
          done.set(a.action_id, cur);
        }
        const activities = [...done.values()];
        totalActivities += activities.reduce((n, x) => n + x.count, 0);
        totalPoints += activities.reduce((n, x) => n + x.points, 0);

        return {
          event: {
            id: r.event_id,
            title: r.title,
            date: r.date,
            time: r.time,
            venue: r.is_online ? null : r.venue,
            is_online: r.is_online,
            type: r.type,
          },
          outcome,
          team:
            r.team_number != null
              ? { number: r.team_number, name: r.team_name }
              : null,
          // In person: a QR with only the registration id (no personal data).
          // Online: the personal join link instead.
          pass:
            upcoming || (seated && r.date === today)
              ? r.is_online
                ? { kind: 'online', join_url: joinUrl(r.id) }
                : {
                    kind: 'qr',
                    qr: await QRCode.toDataURL(
                      JSON.stringify({ registrationId: r.id }),
                      { width: 360, margin: 1 },
                    ),
                  }
              : null,
          activities,
          history: rows.map(toPublicEntry).filter(Boolean),
        };
      }),
    );

    // Agenda and announcements for the events they hold a pass for (today
    // and upcoming); past events only keep their history.
    const live = events.filter((e) => e.pass).map((e) => e.event.id);
    const day = await this.eventDay.forAttendee(live);
    const withDay = events.map((e) => ({
      ...e,
      agenda: day.get(e.event.id)?.agenda ?? [],
      announcements: day.get(e.event.id)?.announcements ?? [],
    }));

    return {
      attendee: { name: attendee.name },
      server_time: new Date().toISOString(),
      utc_offset: utcOffset(),
      link_valid_days: MY_EVENT_LINK_DAYS,
      totals: {
        events: events.length,
        attended: events.filter((e) => e.outcome.key === 'attended').length,
        activities: totalActivities,
        points: totalPoints,
      },
      events: withDay,
    };
  }

  /**
   * Emails the attendee their link. Same answer whether or not the address is
   * registered, so this cannot be used to find out who registered.
   */
  async requestLink(email: string): Promise<{ message: string }> {
    const address = (email ?? '').trim().toLowerCase();
    try {
      const last = this.lastLinkSent.get(address) ?? 0;
      if (address && Date.now() - last > LINK_COOLDOWN_MS) {
        const [attendee] = await this.q(
          `SELECT id, name, email FROM attendees WHERE lower(email) = $1`,
          [address],
        );
        if (attendee) {
          this.lastLinkSent.set(address, Date.now());
          await this.email.sendMyEventLink(
            attendee.email,
            attendee.name,
            myEventUrl(attendee.id),
            MY_EVENT_LINK_DAYS,
          );
        }
      }
    } catch (err) {
      this.logger.error(
        `My Event link request failed: ${(err as Error).message}`,
      );
    }
    return { message: LINK_REQUEST_MESSAGE };
  }

  /** What a station QR is for, before the attendee scans it. */
  async station(code: string) {
    const actionId = verifyStationCode(stationCodeFrom(code));
    if (!actionId)
      throw new NotFoundException('This station code is not valid.');
    const [row] = await this.q(
      `SELECT qa.name, qa.type, qa.state, qa.rules, e.title AS event_title
         FROM qr_actions qa JOIN events e ON e.id = qa.event_id WHERE qa.id = $1`,
      [actionId],
    );
    if (!row)
      throw new NotFoundException('This station is no longer available.');
    return {
      name: row.name,
      type: row.type,
      event_title: row.event_title,
      open: row.state === 'active' && row.rules?.self_scan === true,
      // Lets the page say why it is closed: paused, not open yet, ended, or
      // scanned by a volunteer instead.
      state: row.state,
      self_scan: row.rules?.self_scan === true,
    };
  }

  async scanStation(token: string, code: string, clientScanId?: string) {
    const attendeeId = this.attendeeFrom(token);
    const actionId = verifyStationCode(stationCodeFrom(code));
    if (!actionId)
      throw new NotFoundException('That is not a GDG Kolachi station code.');
    const res = await this.qrActions.selfScan(
      actionId,
      attendeeId,
      clientScanId,
    );
    return {
      result: res.result,
      reason: res.reason,
      replay: res.replay,
      activity: { name: res.action.name, type: res.action.type },
      counts: res.counts,
    };
  }

  // ------------------------------------------------------------------ admin

  async adminLink(attendeeId: string) {
    const [row] = await this.q(`SELECT id FROM attendees WHERE id = $1`, [
      attendeeId,
    ]);
    if (!row) throw new NotFoundException('Attendee not found');
    return { url: myEventUrl(attendeeId), valid_days: MY_EVENT_LINK_DAYS };
  }

  async adminStation(actionId: string) {
    const [row] = await this.q(
      `SELECT qa.name, qa.rules, e.title AS event_title
         FROM qr_actions qa JOIN events e ON e.id = qa.event_id WHERE qa.id = $1`,
      [actionId],
    );
    if (!row) throw new NotFoundException('QR action not found');
    const url = stationUrl(actionId);
    return {
      url,
      self_scan: row.rules?.self_scan === true,
      name: row.name,
      event_title: row.event_title,
      qr_data_url: await QRCode.toDataURL(url, { width: 600, margin: 2 }),
    };
  }
}

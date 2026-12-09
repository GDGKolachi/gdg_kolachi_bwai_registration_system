/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- raw SQL rows */
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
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
  PASSWORD_RESET_MINUTES,
  attendeeToken,
  myEventUrl,
  passwordProblem,
  passwordResetToken,
  passwordResetUrl,
  readPasswordResetToken,
  resetTokenMatches,
  stationCode,
  stationCodeFrom,
  stationUrl,
  toPublicEntry,
  verifyAttendeeToken,
  verifyStationCode,
} from './me.util';

export const RESET_REQUEST_MESSAGE =
  'If that email is registered with us, a link to set a new password is on its way. It works for an hour.';

/** One email per address per this window, whatever the request rate. */
const RESET_COOLDOWN_MS = 2 * 60_000;
const BCRYPT_ROUNDS = 10;
/** Compared against when the email is unknown, so timing does not reveal who has an account. */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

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
  private readonly lastResetSent = new Map<string, number>();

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
        'This link is not valid or has expired. Sign in with your email and password.',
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
      `SELECT id, name, password_hash IS NOT NULL AS has_password,
              onboarded_at IS NOT NULL AS onboarded
         FROM attendees WHERE id = $1`,
      [attendeeId],
    );
    if (!attendee) throw new NotFoundException('This link is not valid.');

    const today = todayInEventZone();
    const registrations = await this.q(
      `SELECT r.id, r.event_id, r.status, r.checked_in, r.deleted_at, r.acknowledgement_expired,
              e.title, e.date, e.time, e.venue, e.is_online, et.name AS type,
              et.slug AS type_slug,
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
    // Their own form submissions (not ones the organizers voided).
    const responses = await this.q(
      `SELECT fr.id, fr.event_id, fr.action_id, fr.answers, fr.revision,
              fr.submitted_at, fr.updated_at, qa.name, qa.state,
              coalesce((qa.form->>'allow_edit')::boolean, false) AS allow_edit
         FROM form_responses fr JOIN qr_actions qa ON qa.id = fr.action_id
        WHERE fr.attendee_id = $1
          AND NOT EXISTS (SELECT 1 FROM activity_log v WHERE v.reverses_id = fr.activity_id)
        ORDER BY fr.submitted_at`,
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
            type_slug: r.type_slug,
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
          forms: responses
            .filter((f) => f.event_id === r.event_id)
            .map((f) => ({
              id: f.id,
              name: f.name,
              answers: f.answers,
              submitted_at: f.submitted_at,
              updated_at: f.revision > 1 ? f.updated_at : null,
              // Where to change the answers, while the form allows it.
              edit_path:
                f.allow_edit && f.state === 'active'
                  ? `/station/${stationCode(f.action_id)}`
                  : null,
            })),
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
      attendee: {
        name: attendee.name,
        has_password: attendee.has_password,
        onboarded: attendee.onboarded,
      },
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
   * The sign-in email: a welcome to their GDG Kolachi profile, the button
   * into it, and the pass QR of their next in-person event when they hold one.
   */
  private async sendWelcome(attendee: {
    id: string;
    name: string;
    email: string;
  }): Promise<boolean> {
    const [next] = await this.q(
      `SELECT r.id, e.title, e.date, e.time, e.venue
         FROM registrations r JOIN events e ON e.id = r.event_id
        WHERE r.attendee_id = $1 AND r.deleted_at IS NULL
          AND NOT r.acknowledgement_expired AND r.status = ANY($2)
          AND NOT e.is_online AND e.date >= $3
        ORDER BY e.date, e.time LIMIT 1`,
      [attendee.id, SEATED_STATUSES, todayInEventZone()],
    );
    return this.email.sendMyEventLink(
      attendee.email,
      attendee.name,
      myEventUrl(attendee.id),
      MY_EVENT_LINK_DAYS,
      next
        ? {
            registrationId: next.id,
            eventTitle: next.title,
            date: next.date,
            time: next.time,
            venue: next.venue,
          }
        : null,
    );
  }

  // --------------------------------------------------------------- account

  /** Records that the first-sign-in walkthrough was shown. */
  async markOnboarded(token: string) {
    const attendeeId = this.attendeeFrom(token);
    await this.q(
      `UPDATE attendees SET onboarded_at = coalesce(onboarded_at, now()) WHERE id = $1`,
      [attendeeId],
    );
    return { onboarded: true };
  }

  /**
   * Sets or changes the password. The link already proves who they are; a
   * change also needs the current password, so a forwarded link cannot take
   * the account over. Forgotten passwords go through the reset email.
   */
  async setPassword(token: string, password: string, currentPassword?: string) {
    const attendeeId = this.attendeeFrom(token);
    const [row] = await this.q(
      `SELECT password_hash FROM attendees WHERE id = $1`,
      [attendeeId],
    );
    if (!row) throw new NotFoundException('This link is not valid.');
    if (row.password_hash) {
      const ok =
        typeof currentPassword === 'string' &&
        (await bcrypt.compare(currentPassword, row.password_hash));
      if (!ok)
        throw new BadRequestException(
          'Your current password is not right. Forgot it? Reset it from the sign-in page.',
        );
    }
    await this.storePassword(attendeeId, password);
    return { has_password: true };
  }

  private async storePassword(attendeeId: string, password: string) {
    const problem = passwordProblem(password);
    if (problem) throw new BadRequestException(problem);
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await this.q(
      `UPDATE attendees SET password_hash = $2, password_set_at = now() WHERE id = $1`,
      [attendeeId, hash],
    );
  }

  /** Email + password sign-in. Answers the same for an unknown email and a wrong password. */
  async login(email: string, password: string) {
    const address = (email ?? '').trim().toLowerCase();
    const [row] = await this.q(
      `SELECT id, password_hash FROM attendees WHERE lower(email) = $1`,
      [address],
    );
    const ok = await bcrypt.compare(
      typeof password === 'string' ? password : '',
      row?.password_hash ?? DUMMY_HASH,
    );
    if (!row?.password_hash || !ok) {
      throw new UnauthorizedException(
        'That email and password do not match. No password yet? Use the set-up link in your approval email.',
      );
    }
    return { token: attendeeToken(row.id) };
  }

  /** Emails a link to choose a new password. Same answer whether or not the address is registered. */
  async forgotPassword(email: string): Promise<{ message: string }> {
    const address = (email ?? '').trim().toLowerCase();
    try {
      const last = this.lastResetSent.get(address) ?? 0;
      if (address && Date.now() - last > RESET_COOLDOWN_MS) {
        // Only approved attendees: someone who already has a password, or
        // holds a shortlisted/confirmed/attended registration. A pending or
        // rejected registrant cannot use a reset to set a first password.
        const [attendee] = await this.q(
          `SELECT a.id, a.name, a.email, a.password_hash
             FROM attendees a
            WHERE lower(a.email) = $1
              AND (a.password_hash IS NOT NULL OR EXISTS (
                    SELECT 1 FROM registrations r
                     WHERE r.attendee_id = a.id AND r.deleted_at IS NULL
                       AND r.status = ANY($2)))`,
          [address, SEATED_STATUSES],
        );
        if (attendee) {
          this.lastResetSent.set(address, Date.now());
          await this.email.sendPasswordReset(
            attendee.email,
            attendee.name,
            passwordResetUrl(
              passwordResetToken(attendee.id, attendee.password_hash),
            ),
            PASSWORD_RESET_MINUTES,
          );
        }
      }
    } catch (err) {
      this.logger.error(
        `Password reset request failed: ${(err as Error).message}`,
      );
    }
    return { message: RESET_REQUEST_MESSAGE };
  }

  /** Sets the new password from a reset link and signs them in. */
  async resetPassword(resetToken: string, password: string) {
    const invalid = () =>
      new BadRequestException(
        'This reset link has expired or was already used. Ask for a new one.',
      );
    const parsed = readPasswordResetToken(resetToken);
    if (!parsed) throw invalid();
    const [row] = await this.q(
      `SELECT id, password_hash FROM attendees WHERE id = $1`,
      [parsed.attendeeId],
    );
    if (!row || !resetTokenMatches(parsed.version, row.password_hash))
      throw invalid();
    await this.storePassword(row.id, password);
    return { token: attendeeToken(row.id) };
  }

  /** What a station QR is for, before the attendee scans it. */
  async station(code: string) {
    const actionId = verifyStationCode(stationCodeFrom(code));
    if (!actionId)
      throw new NotFoundException('This station code is not valid.');
    const [row] = await this.q(
      `SELECT qa.name, qa.description, qa.type, qa.state, qa.rules, qa.form, e.title AS event_title
         FROM qr_actions qa JOIN events e ON e.id = qa.event_id WHERE qa.id = $1`,
      [actionId],
    );
    if (!row)
      throw new NotFoundException('This station is no longer available.');
    const rules = row.rules ?? {};
    return {
      name: row.name,
      description: row.description,
      type: row.type,
      // Form stations: the questions, plus when it closes and how many
      // submissions a person may make.
      form: row.type === 'form' ? row.form : null,
      window_end: rules.window_end ?? null,
      max_per_attendee: rules.max_per_attendee ?? 1,
      event_title: row.event_title,
      open: row.state === 'active' && row.rules?.self_scan === true,
      // Lets the page say why it is closed: paused, not open yet, ended, or
      // scanned by a volunteer instead.
      state: row.state,
      self_scan: row.rules?.self_scan === true,
    };
  }

  async scanStation(
    token: string,
    code: string,
    clientScanId?: string,
    answers?: unknown,
  ) {
    const attendeeId = this.attendeeFrom(token);
    const actionId = verifyStationCode(stationCodeFrom(code));
    if (!actionId)
      throw new NotFoundException('That is not a GDG Kolachi station code.');
    const res = await this.qrActions.selfScan(
      actionId,
      attendeeId,
      clientScanId,
      answers,
    );
    return {
      result: res.result,
      reason: res.reason,
      replay: res.replay,
      response_id: res.response_id,
      activity: { name: res.action.name, type: res.action.type },
      counts: res.counts,
    };
  }

  async stationResponses(token: string, code: string) {
    const attendeeId = this.attendeeFrom(token);
    const actionId = verifyStationCode(stationCodeFrom(code));
    if (!actionId)
      throw new NotFoundException('That is not a GDG Kolachi station code.');
    return this.qrActions.myResponses(actionId, attendeeId);
  }

  async updateResponse(token: string, responseId: string, answers: unknown) {
    const attendeeId = this.attendeeFrom(token);
    return this.qrActions.updateFormResponse(responseId, attendeeId, answers);
  }

  // ------------------------------------------------------------------ admin

  async adminLink(attendeeId: string) {
    const [row] = await this.q(`SELECT id FROM attendees WHERE id = $1`, [
      attendeeId,
    ]);
    if (!row) throw new NotFoundException('Attendee not found');
    return { url: myEventUrl(attendeeId), valid_days: MY_EVENT_LINK_DAYS };
  }

  /** Organizers emailing someone their sign-in link (and pass), e.g. testers. */
  async adminSendLink(attendeeId: string) {
    const [attendee] = await this.q(
      `SELECT id, name, email FROM attendees WHERE id = $1`,
      [attendeeId],
    );
    if (!attendee) throw new NotFoundException('Attendee not found');
    const sent = await this.sendWelcome(attendee);
    if (!sent)
      throw new BadRequestException(
        'The email could not be sent. Check that email sending is configured.',
      );
    return { sent: true, email: attendee.email };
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

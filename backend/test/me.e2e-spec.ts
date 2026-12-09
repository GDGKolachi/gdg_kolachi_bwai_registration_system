/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for the attendee-facing My Event page and booth
 * self-scan: signed links, what attendees may see, and station QRs.
 *
 * Boots the real AppModule against a throwaway Postgres database, the same
 * way credits.e2e-spec.ts does (same env defaults).
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { ThrottlerStorage } from '@nestjs/throttler';

process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_PORT = process.env.DB_PORT || '54329';
process.env.DB_USER = process.env.DB_USER || 'postgres';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'postgres';
process.env.DB_NAME = 'gdg_bwai_test';
delete process.env.DATABASE_URL;
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.ADMIN_EMAIL = 'super@test.example';
process.env.ADMIN_PASSWORD = 'super-pass-123';
process.env.CREDITS_WORKER_ENABLED = 'false';
process.env.APP_URL = 'https://register.example.test';
process.env.FRONTEND_URL = 'https://register.example.test';
delete process.env.RESEND_API_KEY;

/* eslint-disable @typescript-eslint/no-require-imports */
const { AppModule } = require('../src/app.module');
const { RESET_REQUEST_MESSAGE } = require('../src/me/me.service');
/* eslint-enable @typescript-eslint/no-require-imports */

const noThrottleStorage = {
  // eslint-disable-next-line @typescript-eslint/require-await
  increment: async () => ({
    totalHits: 1,
    timeToExpire: 60,
    isBlocked: false,
    timeToBlockExpire: 0,
  }),
};

describe('My Event and booth self-scan (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let organizer: string;
  let volunteer: string;
  let token: string;
  let attendeeId: string;
  const events: Record<string, string> = {};
  const regs: Record<string, string> = {};
  const unique = `${Date.now()}`;
  const EMAIL = `me-${unique}@test.example`;
  const PHONE = '03009876543';
  const CNIC = '4210199988877';

  const http = () => request(app.getHttpServer());
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function login(email: string, password: string) {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(201);
    return res.body.access_token as string;
  }

  async function createEvent(title: string, date: string, isOnline = false) {
    const [type] = await db.query(
      `SELECT id FROM event_types WHERE slug = 'talks'`,
    );
    const res = await http()
      .post('/api/admin/events')
      .set(as(organizer))
      .send({
        event_type_id: type.id,
        title,
        description: 'Test event',
        date,
        time: '09:00',
        venue: isOnline ? 'Online' : 'Expo Centre',
        is_online: isOnline,
        max_capacity: 100,
        status: 'open',
      })
      .expect(201);
    return res.body.id as string;
  }

  async function register(eventId: string) {
    const res = await http()
      .post('/api/registrations')
      .send({
        name: 'Hina Siddiqui',
        email: EMAIL,
        phone: PHONE,
        university_org: 'FAST',
        linkedin: 'https://linkedin.com/in/hina',
        cnic: CNIC,
        gender: 'Female',
        best_describes_you: 'Student',
        motivation: 'To learn.',
        event_id: eventId,
      })
      .expect(201);
    return res.body as { id: string; attendee_id: string };
  }

  async function createAction(eventId: string, body: Record<string, unknown>) {
    const res = await http()
      .post(`/api/admin/events/${eventId}/qr-actions`)
      .set(as(organizer))
      .send(body)
      .expect(201);
    await http()
      .post(`/api/admin/qr-actions/${res.body.id}/state`)
      .set(as(organizer))
      .send({ state: 'active' })
      .expect(200);
    return res.body.id as string;
  }

  const station = async (actionId: string) =>
    (
      await http()
        .get(`/api/admin/qr-actions/${actionId}/station`)
        .set(as(organizer))
        .expect(200)
    ).body;

  const codeOf = (url: string) => url.split('/station/')[1];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue(noThrottleStorage)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();
    await app.listen(0);
    db = app.get(DataSource);

    const hash = await bcrypt.hash('test-pass-123', 4);
    for (const [email, role] of [
      ['me-organizer@test.example', 'organizer'],
      ['me-volunteer@test.example', 'volunteer'],
    ]) {
      await db.query(
        `INSERT INTO admins (email, password_hash, name, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, password_hash = EXCLUDED.password_hash`,
        [email, hash, `Secret ${role} name`, role],
      );
    }
    organizer = await login('me-organizer@test.example', 'test-pass-123');
    volunteer = await login('me-volunteer@test.example', 'test-pass-123');

    events.past = await createEvent(`Past ${unique}`, '2025-04-12');
    events.upcoming = await createEvent(`Upcoming ${unique}`, '2099-12-12');
    events.online = await createEvent(`Online ${unique}`, '2099-11-01', true);
    events.other = await createEvent(`Not registered ${unique}`, '2099-10-01');

    const past = await register(events.past);
    attendeeId = past.attendee_id;
    regs.past = past.id;
    regs.upcoming = (await register(events.upcoming)).id;
    regs.online = (await register(events.online)).id;
    for (const id of Object.values(regs)) {
      await http()
        .patch(`/api/admin/registrations/${id}/status`)
        .set(as(organizer))
        .send({ status: 'confirmed' })
        .expect(200);
    }
    await http()
      .patch(`/api/admin/qr-scan/${regs.past}/attend`)
      .set(as(organizer))
      .expect(200);

    // At the past event: an accepted booth, a refused raffle, a voided swag scan.
    const booth = await createAction(events.past, {
      name: 'Cloud booth',
      type: 'booth',
      points: 10,
    });
    const raffle = await createAction(events.past, {
      name: 'Raffle',
      type: 'raffle',
      rules: { prerequisites: [{ action_id: booth, min_count: 3 }] },
    });
    const swag = await createAction(events.past, {
      name: 'Swag desk',
      type: 'swag',
    });
    const scan = (id: string) =>
      http()
        .post(`/api/admin/qr-actions/${id}/scan`)
        .set(as(volunteer))
        .send({ qr_data: regs.past })
        .expect(200);
    await scan(booth);
    await scan(raffle);
    const swagScan = await scan(swag);
    await http()
      .post(`/api/admin/qr-actions/scans/${swagScan.body.entry_id}/void`)
      .set(as(organizer))
      .send({ reason: 'Private void reason' })
      .expect(200);

    // Organizer-side records that must never reach the attendee.
    await http()
      .post(`/api/admin/attendees/${attendeeId}/notes`)
      .set(as(organizer))
      .send({ body: 'Private organizer note' })
      .expect(201);
    const pools = await http()
      .get('/api/admin/talent-pools')
      .set(as(organizer))
      .expect(200);
    await http()
      .post(`/api/admin/talent-pools/${pools.body[0].id}/members/${attendeeId}`)
      .set(as(organizer))
      .send({ state: 'candidate', reason: 'Private pool reason' })
      .expect(200);

    const link = await http()
      .get(`/api/admin/attendees/${attendeeId}/my-event-link`)
      .set(as(organizer))
      .expect(200);
    expect(link.body.url).toMatch(/^https:\/\/register\.example\.test\/me\//);
    token = link.body.url.split('/me/')[1];
  });

  afterAll(async () => {
    try {
      for (const id of Object.values(events)) {
        await db.query(`DELETE FROM registrations WHERE event_id = $1`, [id]);
        await db.query(`DELETE FROM events WHERE id = $1`, [id]);
      }
      if (attendeeId) {
        await db.query(`DELETE FROM attendees WHERE id = $1`, [attendeeId]);
      }
    } finally {
      await app.close();
    }
  });

  it('only organizers can get an attendee link or a station QR', async () => {
    await http()
      .get(`/api/admin/attendees/${attendeeId}/my-event-link`)
      .set(as(volunteer))
      .expect(403);
  });

  it('refuses malformed and forged links', async () => {
    await http().get('/api/public/me/not-a-token').expect(404);
    const [, exp, sig] = token.split('.');
    await http()
      .get(`/api/public/me/11111111-1111-4111-8111-111111111111.${exp}.${sig}`)
      .expect(404);
  });

  it('shows passes for upcoming events and history for past ones', async () => {
    const res = await http().get(`/api/public/me/${token}`).expect(200);
    const byId = Object.fromEntries(
      res.body.events.map((e: any) => [e.event.id, e]),
    );

    expect(res.body.attendee).toEqual({ name: 'Hina Siddiqui' });
    expect(res.body.totals).toEqual({
      events: 3,
      attended: 1,
      activities: 1,
      points: 10,
    });

    expect(byId[events.upcoming].pass.kind).toBe('qr');
    expect(byId[events.upcoming].pass.qr).toMatch(/^data:image\/png;base64,/);
    expect(byId[events.online].pass).toEqual({
      kind: 'online',
      join_url: expect.stringMatching(/\/join\//),
    });
    expect(byId[events.past].pass).toBeNull();
    expect(byId[events.other]).toBeUndefined();

    expect(byId[events.past].outcome.key).toBe('attended');
    expect(byId[events.past].activities).toEqual([
      { name: 'Cloud booth', count: 1, points: 10 },
    ]);
    expect(byId[events.past].history.map((h: any) => h.text)).toEqual([
      'You registered',
      'Your seat was confirmed',
      'Marked as attended',
      'Checked in',
      'Cloud booth (+10)',
    ]);
  });

  it('never exposes personal data, refusals or organizer records', async () => {
    const res = await http().get(`/api/public/me/${token}`).expect(200);
    const body = JSON.stringify(res.body);
    for (const secret of [
      CNIC,
      PHONE,
      EMAIL,
      'Secret organizer name',
      'Secret volunteer name',
      'Raffle',
      'Swag desk',
      'Private void reason',
      'Private organizer note',
      'Private pool reason',
      regs.past,
    ]) {
      expect(body).not.toContain(secret);
    }
  });

  it('has no public sign-in link endpoint', async () => {
    await http()
      .post('/api/public/me/request-link')
      .send({ email: EMAIL })
      .expect(404);
  });

  it('answers a password reset request the same way for known and unknown emails', async () => {
    const known = await http()
      .post('/api/public/me/forgot-password')
      .send({ email: EMAIL.toUpperCase() })
      .expect(200);
    const unknown = await http()
      .post('/api/public/me/forgot-password')
      .send({ email: `nobody-${unique}@test.example` })
      .expect(200);
    expect(known.body).toEqual({ message: RESET_REQUEST_MESSAGE });
    expect(unknown.body).toEqual(known.body);
    await http()
      .post('/api/public/me/forgot-password')
      .send({ email: 'not-an-email' })
      .expect(400);
  });

  describe('booth self-scan', () => {
    let boothId: string;
    let code: string;
    const selfScan = (c: string, t = token, extra = {}) =>
      http()
        .post(`/api/public/me/${t}/stations/${c}/scan`)
        .send(extra)
        .expect(200)
        .then((r) => r.body);

    beforeAll(async () => {
      boothId = await createAction(events.upcoming, {
        name: 'Gemini booth',
        type: 'booth',
        points: 5,
      });
      const s = await station(boothId);
      expect(s.self_scan).toBe(false);
      expect(s.qr_data_url).toMatch(/^data:image\/png;base64,/);
      code = codeOf(s.url);
    });

    it('is refused while the action does not allow self-scan', async () => {
      const info = await http().get(`/api/public/stations/${code}`).expect(200);
      expect(info.body).toMatchObject({ name: 'Gemini booth', open: false });
      const res = await selfScan(code);
      expect(res).toMatchObject({
        result: 'rejected',
        reason: 'Self-scan is off for this activity',
      });
    });

    it('records the attendee as the actor once allowed, then reports duplicates', async () => {
      await http()
        .patch(`/api/admin/qr-actions/${boothId}`)
        .set(as(organizer))
        .send({ rules: { self_scan: true } })
        .expect(200);
      const info = await http().get(`/api/public/stations/${code}`).expect(200);
      expect(info.body.open).toBe(true);

      const first = await selfScan(code, token, {
        client_scan_id: 'self-0001-abcd',
      });
      expect(first).toMatchObject({
        result: 'accepted',
        activity: { name: 'Gemini booth', type: 'booth' },
      });
      const retry = await selfScan(code, token, {
        client_scan_id: 'self-0001-abcd',
      });
      expect(retry).toMatchObject({ result: 'accepted', replay: true });
      expect((await selfScan(code)).result).toBe('duplicate');

      const [row] = await db.query(
        `SELECT actor_type, actor_id, source FROM activity_log
          WHERE action_id = $1 AND result = 'accepted'`,
        [boothId],
      );
      expect(row).toEqual({
        actor_type: 'attendee',
        actor_id: null,
        source: 'station_self_scan',
      });

      // The station page posts whatever the phone scanned: a full URL works too.
      const viaUrl = await http()
        .post(
          `/api/public/me/${token}/stations/${encodeURIComponent(`https://x.test/station/${code}`)}/scan`,
        )
        .send({})
        .expect(200);
      expect(viaUrl.body.result).toBe('duplicate');
    });

    it('refuses a station at an event the attendee is not registered for', async () => {
      const otherBooth = await createAction(events.other, {
        name: 'Other booth',
        type: 'booth',
        rules: { self_scan: true },
      });
      const res = await http()
        .post(
          `/api/public/me/${token}/stations/${codeOf((await station(otherBooth)).url)}/scan`,
        )
        .send({})
        .expect(400);
      expect(res.body.message).toBe('You are not registered for this event');
    });

    it('refuses forged station codes and expired-looking links', async () => {
      const sig = code.split('.')[1];
      await http()
        .post(
          `/api/public/me/${token}/stations/11111111-1111-4111-8111-111111111111.${sig}/scan`,
        )
        .send({})
        .expect(404);
      await http()
        .post(`/api/public/me/garbage/stations/${code}/scan`)
        .send({})
        .expect(404);
    });

    it('never allows self-scan for check-in', async () => {
      await http()
        .post(`/api/admin/events/${events.upcoming}/qr-actions`)
        .set(as(organizer))
        .send({ name: 'Door', type: 'check_in', rules: { self_scan: true } })
        .expect(400);
    });
  });

  describe('form stations', () => {
    let formId: string;
    let code: string;
    const FORM = {
      intro: 'Tell us how it went',
      allow_edit: true,
      fields: [
        { id: 'project', type: 'short_text', label: 'Project name', required: true },
        { id: 'track', type: 'multiple_choice', label: 'Track', options: ['AI', 'Web'], required: true },
        { id: 'stars', type: 'rating', label: 'Overall', max: 5 },
      ],
    };
    const submit = (body: Record<string, unknown>, expectStatus = 200) =>
      http()
        .post(`/api/public/me/${token}/stations/${code}/scan`)
        .send(body)
        .expect(expectStatus)
        .then((r) => r.body);
    const count = async () =>
      (
        await db.query(
          `SELECT count(*)::int AS n FROM activity_log WHERE action_id = $1`,
          [formId],
        )
      )[0].n as number;

    beforeAll(async () => {
      // The past event's registration is checked in, which forms need.
      formId = await createAction(events.past, {
        name: 'Project submission',
        type: 'form',
        points: 5,
        form: FORM,
      });
      code = codeOf((await station(formId)).url);
    });

    it('needs a valid form to create one', async () => {
      await http()
        .post(`/api/admin/events/${events.past}/qr-actions`)
        .set(as(organizer))
        .send({ name: 'Empty', type: 'form', form: { fields: [] } })
        .expect(400);
      const action = await http()
        .get(`/api/admin/qr-actions/${formId}`)
        .set(as(organizer))
        .expect(200);
      expect(action.body.rules.self_scan).toBe(true);
      expect(action.body.form.fields).toHaveLength(3);
    });

    it('shows the questions on the station page', async () => {
      const info = await http().get(`/api/public/stations/${code}`).expect(200);
      expect(info.body).toMatchObject({ type: 'form', open: true, max_per_attendee: 1 });
      expect(info.body.form.fields.map((f: any) => f.id)).toEqual(['project', 'track', 'stars']);
    });

    it('is not offered to volunteers, who cannot scan it', async () => {
      const lookup = await http()
        .post(`/api/admin/events/${events.past}/scan-lookup`)
        .set(as(volunteer))
        .send({ qr_data: regs.past })
        .expect(200);
      expect(lookup.body.actions.map((a: any) => a.id)).not.toContain(formId);
      await http()
        .post(`/api/admin/qr-actions/${formId}/scan`)
        .set(as(volunteer))
        .send({ qr_data: regs.past })
        .expect(400);
      const active = await http()
        .get('/api/admin/qr-actions/active')
        .set(as(volunteer))
        .expect(200);
      expect(active.body.map((a: any) => a.id)).not.toContain(formId);
    });

    it('checks answers before recording anything', async () => {
      await submit({}, 400);
      const missing = await submit({ answers: { track: 'AI' } }, 400);
      expect(missing.message).toBe('Please answer “Project name”');
      await submit({ answers: { project: 'X', track: 'Mobile' } }, 400);
      expect(await count()).toBe(0);
    });

    let responseId: string;
    it('records one response against the attendee, then reports duplicates', async () => {
      const first = await submit({
        client_scan_id: 'form-0001-abcd',
        answers: { project: '  Kolachi bot ', track: 'AI', stars: 4 },
      });
      expect(first).toMatchObject({ result: 'accepted', activity: { type: 'form' } });
      responseId = first.response_id;
      expect(responseId).toBeTruthy();

      const retry = await submit({
        client_scan_id: 'form-0001-abcd',
        answers: { project: 'Kolachi bot', track: 'AI' },
      });
      expect(retry).toMatchObject({ replay: true, response_id: responseId });
      const again = await submit({ answers: { project: 'Second', track: 'Web' } });
      expect(again.result).toBe('duplicate');

      const rows = await db.query(
        `SELECT attendee_id, registration_id, answers FROM form_responses WHERE action_id = $1`,
        [formId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ attendee_id: attendeeId, registration_id: regs.past });
      expect(rows[0].answers[0]).toEqual({
        id: 'project',
        label: 'Project name',
        type: 'short_text',
        value: 'Kolachi bot',
      });
    });

    it('lets the attendee change their answers, keeping the old ones', async () => {
      const mine = await http()
        .get(`/api/public/me/${token}/stations/${code}/responses`)
        .expect(200);
      expect(mine.body.responses).toHaveLength(1);
      // The limit of one is reached, so another would count as a duplicate.
      expect(mine.body.eligibility.result).toBe('duplicate');

      const updated = await http()
        .post(`/api/public/me/${token}/responses/${responseId}`)
        .send({ answers: { project: 'Kolachi bot v2', track: 'Web', stars: 5 } })
        .expect(200);
      expect(updated.body.revision).toBe(2);
      const [rev] = await db.query(
        `SELECT revision, answers FROM form_response_revisions WHERE response_id = $1`,
        [responseId],
      );
      expect(rev.revision).toBe(1);
      expect(rev.answers[0].value).toBe('Kolachi bot');

      // Someone else's id is not theirs to edit.
      await http()
        .post(`/api/public/me/${token}/responses/00000000-0000-4000-8000-000000000000`)
        .send({ answers: { project: 'X', track: 'AI' } })
        .expect(404);
    });

    it('shows the response on My Event, the profile and the event submissions', async () => {
      const me = await http().get(`/api/public/me/${token}`).expect(200);
      const past = me.body.events.find((e: any) => e.event.id === events.past);
      expect(past.forms).toHaveLength(1);
      expect(past.forms[0]).toMatchObject({ name: 'Project submission' });
      expect(past.forms[0].edit_path).toMatch(/^\/station\//);
      const texts = past.history.map((h: any) => h.text);
      expect(texts).toContain('Submitted “Project submission” (+5)');
      expect(texts).toContain('Updated your answers to “Project submission”');

      const profile = await http()
        .get(`/api/admin/attendees/${attendeeId}`)
        .set(as(organizer))
        .expect(200);
      const entry = profile.body.events.find((e: any) => e.event.id === events.past);
      expect(entry.forms).toHaveLength(1);
      expect(entry.forms[0].answers[0].value).toBe('Kolachi bot v2');

      const forms = await http()
        .get(`/api/admin/events/${events.past}/forms`)
        .set(as(organizer))
        .expect(200);
      expect(forms.body).toEqual([
        expect.objectContaining({ id: formId, responses: 1, people: 1 }),
      ]);
      const list = await http()
        .get(`/api/admin/qr-actions/${formId}/responses`)
        .set(as(organizer))
        .expect(200);
      expect(list.body.responses).toHaveLength(1);
      expect(list.body.responses[0]).toMatchObject({
        attendee_name: 'Hina Siddiqui',
        revision: 2,
        voided: false,
      });
    });

    it('can be opened before check-in when the form says so', async () => {
      // The upcoming event's registration is confirmed but not checked in.
      const pre = await createAction(events.upcoming, {
        name: 'Pre-event survey',
        type: 'form',
        form: FORM,
      });
      const c = codeOf((await station(pre)).url);
      const status = async () =>
        (
          await http()
            .get(`/api/public/me/${token}/stations/${c}/responses`)
            .expect(200)
        ).body.eligibility;
      expect(await status()).toEqual({
        result: 'rejected',
        reason: 'Not checked in yet. Check in at the entrance first',
      });

      const edited = await http()
        .patch(`/api/admin/qr-actions/${pre}`)
        .set(as(organizer))
        .send({ rules: { require_checked_in: false } })
        .expect(200);
      expect(edited.body.rules.require_checked_in).toBe(false);
      expect((await status()).result).toBe('accepted');
      const sent = await http()
        .post(`/api/public/me/${token}/stations/${c}/scan`)
        .send({ answers: { project: 'Early bird', track: 'Web' } })
        .expect(200);
      expect(sent.body.result).toBe('accepted');
    });

    it('hides a voided response from the attendee and marks it for organizers', async () => {
      const [scan] = await db.query(
        `SELECT activity_id FROM form_responses WHERE id = $1`,
        [responseId],
      );
      await http()
        .post(`/api/admin/qr-actions/scans/${scan.activity_id}/void`)
        .set(as(organizer))
        .send({ reason: 'Duplicate team entry' })
        .expect(200);
      const me = await http().get(`/api/public/me/${token}`).expect(200);
      const past = me.body.events.find((e: any) => e.event.id === events.past);
      expect(past.forms).toHaveLength(0);
      await http()
        .post(`/api/public/me/${token}/responses/${responseId}`)
        .send({ answers: { project: 'Again', track: 'AI' } })
        .expect(400);
      const list = await http()
        .get(`/api/admin/qr-actions/${formId}/responses`)
        .set(as(organizer))
        .expect(200);
      expect(list.body.responses[0].voided).toBe(true);
    });
  });
});

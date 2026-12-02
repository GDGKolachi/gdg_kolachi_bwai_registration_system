/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for attendee profiles: the directory, the profile split by
 * event, organizer notes, talent pools and the view audit.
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

describe('Attendee profiles (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let superToken: string;
  let organizer: string;
  let volunteer: string;
  let attendeeId: string;
  const events: Record<string, string> = {};
  const regs: Record<string, string> = {};
  const unique = `${Date.now()}`;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function login(email: string, password: string) {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(201);
    return res.body.access_token as string;
  }

  async function createEvent(title: string, date: string, slug = 'talks') {
    const [type] = await db.query(
      `SELECT id FROM event_types WHERE slug = $1`,
      [slug],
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
        venue: 'Test venue',
        max_capacity: 100,
        status: 'open',
        allow_exceptions: true,
      })
      .expect(201);
    return res.body.id as string;
  }

  async function register(eventId: string, email: string) {
    const res = await http()
      .post('/api/registrations')
      .send({
        name: 'Ayesha Khan',
        email,
        phone: '03001234567',
        university_org: 'NED University',
        linkedin: 'https://linkedin.com/in/ayesha',
        cnic: '4210112345671',
        gender: 'Female',
        best_describes_you: 'Young Professional',
        motivation: 'To learn.',
        event_id: eventId,
      })
      .expect(201);
    return res.body as { id: string; attendee_id: string };
  }

  const setStatus = (id: string, status: string) =>
    http()
      .patch(`/api/admin/registrations/${id}/status`)
      .set(as(organizer))
      .send({ status })
      .expect(200);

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
      ['prof-organizer@test.example', 'organizer'],
      ['prof-volunteer@test.example', 'volunteer'],
    ]) {
      await db.query(
        `INSERT INTO admins (email, password_hash, name, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, password_hash = EXCLUDED.password_hash`,
        [email, hash, `Test ${role}`, role],
      );
    }
    superToken = await login('super@test.example', 'super-pass-123');
    organizer = await login('prof-organizer@test.example', 'test-pass-123');
    volunteer = await login('prof-volunteer@test.example', 'test-pass-123');

    // One person across four events: attended, no-show, upcoming, and a workshop
    // they asked an exception for (refused).
    events.attended = await createEvent(
      `Workshop ${unique}`,
      '2025-04-12',
      'workshop',
    );
    events.noShow = await createEvent(`Lounge ${unique}`, '2025-08-02');
    events.upcoming = await createEvent(`DevFest ${unique}`, '2099-12-12');
    events.exception = await createEvent(
      `Second workshop ${unique}`,
      '2025-05-10',
      'workshop',
    );

    const email = `profile-${unique}@test.example`;
    const a = await register(events.attended, email);
    attendeeId = a.attendee_id;
    regs.attended = a.id;
    regs.noShow = (await register(events.noShow, email)).id;
    regs.upcoming = (await register(events.upcoming, email)).id;

    await setStatus(regs.attended, 'confirmed');
    await http()
      .patch(`/api/admin/qr-scan/${regs.attended}/attend`)
      .set(as(organizer))
      .expect(200);
    await setStatus(regs.noShow, 'confirmed');
    await setStatus(regs.upcoming, 'shortlisted');

    // A booth stamp at the attended event.
    const action = await http()
      .post(`/api/admin/events/${events.attended}/qr-actions`)
      .set(as(organizer))
      .send({ name: 'Cloud booth', type: 'booth', points: 10 })
      .expect(201);
    await http()
      .post(`/api/admin/qr-actions/${action.body.id}/state`)
      .set(as(organizer))
      .send({ state: 'active' })
      .expect(200);
    await http()
      .post(`/api/admin/qr-actions/${action.body.id}/scan`)
      .set(as(volunteer))
      .send({ qr_data: regs.attended })
      .expect(200);

    const ex = await http()
      .post('/api/exceptions')
      .send({
        email,
        requested_event_id: events.exception,
        reason: 'I missed the first one',
      })
      .expect(201);
    await http()
      .patch(`/api/admin/exceptions/${ex.body.id}/reject`)
      .set(as(organizer))
      .expect(200);
  });

  afterAll(async () => {
    try {
      for (const id of Object.values(events)) {
        await db.query(`DELETE FROM registrations WHERE event_id = $1`, [id]);
        await db.query(
          `DELETE FROM exception_requests WHERE requested_event_id = $1`,
          [id],
        );
        await db.query(`DELETE FROM events WHERE id = $1`, [id]);
      }
      if (attendeeId)
        await db.query(`DELETE FROM attendees WHERE id = $1`, [attendeeId]);
    } finally {
      await app.close();
    }
  });

  it('is for organizers only', async () => {
    await http().get('/api/admin/attendees').set(as(volunteer)).expect(403);
    await http()
      .get(`/api/admin/attendees/${attendeeId}`)
      .set(as(volunteer))
      .expect(403);
    await http().get('/api/admin/talent-pools').set(as(volunteer)).expect(403);
  });

  it('lists the attendee in the directory with lifetime figures', async () => {
    const res = await http()
      .get('/api/admin/attendees')
      .query({ q: `profile-${unique}` })
      .set(as(organizer))
      .expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.data[0]).toMatchObject({
      id: attendeeId,
      name: 'Ayesha Khan',
      events_registered: 3,
      events_attended: 1,
      seated_past: 2,
      show_up_rate: 0.5,
      actions_completed: 1,
      points: 10,
      pools: [],
    });
  });

  it('splits the profile by event, each with its own outcome and timeline', async () => {
    const res = await http()
      .get(`/api/admin/attendees/${attendeeId}`)
      .set(as(organizer))
      .expect(200);
    const p = res.body;
    expect(p.attendee).not.toHaveProperty('cnic');
    expect(p.summary).toMatchObject({
      events_registered: 3,
      events_attended: 1,
      no_shows: 1,
      show_up_rate: 0.5,
      actions_completed: 1,
      points: 10,
    });

    const byEvent = Object.fromEntries(
      p.events.map((e: any) => [e.event.id, e]),
    );
    expect(byEvent[events.attended].outcome.key).toBe('attended');
    expect(byEvent[events.noShow].outcome.key).toBe('no_show');
    expect(byEvent[events.upcoming].outcome.key).toBe('upcoming');
    expect(byEvent[events.attended].actions).toEqual([
      expect.objectContaining({
        name: 'Cloud booth',
        type: 'booth',
        count: 1,
        points: 10,
      }),
    ]);

    // Each event only carries its own history.
    for (const e of p.events) {
      expect(e.timeline.every((t: any) => t.event_id === e.event.id)).toBe(
        true,
      );
    }
    const kinds = byEvent[events.attended].timeline.map((t: any) => t.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'registration.created',
        'registration.status_changed',
        'checkin.checked_in',
        'qr_action.scan',
      ]),
    );
    expect(
      byEvent[events.noShow].timeline.map((t: any) => t.kind),
    ).not.toContain('qr_action.scan');

    // Newest event first.
    expect(p.events[0].event.id).toBe(events.upcoming);

    // A refused exception request: an event with history but no registration.
    expect(byEvent[events.exception]).toMatchObject({
      registration: null,
      outcome: { key: 'no_registration' },
    });
    expect(byEvent[events.exception].timeline.map((t: any) => t.kind)).toEqual([
      'exception.submitted',
      'exception.rejected',
    ]);
  });

  it('adds notes, optionally about one event', async () => {
    await http()
      .post(`/api/admin/attendees/${attendeeId}/notes`)
      .set(as(organizer))
      .send({ body: 'Ran the help desk unasked.', event_id: events.attended })
      .expect(201);
    await http()
      .post(`/api/admin/attendees/${attendeeId}/notes`)
      .set(as(organizer))
      .send({ body: '   ' })
      .expect(400);
    const res = await http()
      .get(`/api/admin/attendees/${attendeeId}`)
      .set(as(organizer))
      .expect(200);
    expect(res.body.notes[0]).toMatchObject({
      body: 'Ran the help desk unasked.',
      event_id: events.attended,
      author_name: 'Test organizer',
    });
  });

  it('moves people through talent pools with a reason each time', async () => {
    const pools = await http()
      .get('/api/admin/talent-pools')
      .set(as(organizer))
      .expect(200);
    const volunteerPool = pools.body.find((p: any) => p.name === 'Volunteer');
    expect(volunteerPool).toBeTruthy();
    const decide = (state: string, reason: string) =>
      http()
        .post(
          `/api/admin/talent-pools/${volunteerPool.id}/members/${attendeeId}`,
        )
        .set(as(organizer))
        .send({ state, reason });

    await decide('candidate', '').expect(400);
    await decide('left', 'Never joined').expect(400);
    await decide('candidate', 'Helped at the desk').expect(200);
    await decide('candidate', 'Again').expect(400);
    await decide('active', 'Led the check-in team at DevFest').expect(200);

    const members = await http()
      .get(`/api/admin/talent-pools/${volunteerPool.id}/members`)
      .set(as(organizer))
      .expect(200);
    expect(
      members.body.find((m: any) => m.attendee_id === attendeeId),
    ).toMatchObject({
      state: 'active',
      reason: 'Led the check-in team at DevFest',
      events_attended: 1,
    });

    const filtered = await http()
      .get('/api/admin/attendees')
      .query({ pool_id: volunteerPool.id, q: `profile-${unique}` })
      .set(as(organizer))
      .expect(200);
    expect(filtered.body.data[0].pools).toEqual([
      { id: volunteerPool.id, name: 'Volunteer', state: 'active' },
    ]);

    const profile = await http()
      .get(`/api/admin/attendees/${attendeeId}`)
      .set(as(organizer))
      .expect(200);
    expect(
      profile.body.pool_history.map((h: any) => [
        h.from_state,
        h.to_state,
        h.reason,
      ]),
    ).toEqual([
      ['candidate', 'active', 'Led the check-in team at DevFest'],
      [null, 'candidate', 'Helped at the desk'],
    ]);
  });

  it('creates and archives pools, refusing duplicate names', async () => {
    const created = await http()
      .post('/api/admin/talent-pools')
      .set(as(organizer))
      .send({
        name: `Mentors ${unique}`,
        description: 'Can mentor at hackathons',
      })
      .expect(201);
    await http()
      .post('/api/admin/talent-pools')
      .set(as(organizer))
      .send({ name: `Mentors ${unique}` })
      .expect(409);
    await http()
      .patch(`/api/admin/talent-pools/${created.body.id}`)
      .set(as(organizer))
      .send({ archived: true })
      .expect(200);
    await http()
      .post(`/api/admin/talent-pools/${created.body.id}/members/${attendeeId}`)
      .set(as(organizer))
      .send({ state: 'candidate', reason: 'Good mentor' })
      .expect(400);
    const list = await http()
      .get('/api/admin/talent-pools')
      .set(as(organizer))
      .expect(200);
    expect(list.body.some((p: any) => p.id === created.body.id)).toBe(false);
  });

  it('records who viewed a profile, visible to super admins only', async () => {
    await http()
      .get(`/api/admin/attendees/${attendeeId}/views`)
      .set(as(organizer))
      .expect(403);
    const res = await http()
      .get(`/api/admin/attendees/${attendeeId}/views`)
      .set(as(superToken))
      .expect(200);
    expect(res.body.length).toBeGreaterThanOrEqual(3);
    expect(res.body[0]).toMatchObject({ admin_name: 'Test organizer' });
  });

  it('keeps organizer records out of the attendee activity log', async () => {
    const kinds = await db.query(
      `SELECT DISTINCT kind FROM activity_log WHERE attendee_id = $1`,
      [attendeeId],
    );
    expect(
      kinds
        .map((k: any) => k.kind)
        .some((k: string) => /pool|note|view/.test(k)),
    ).toBe(false);
  });
});

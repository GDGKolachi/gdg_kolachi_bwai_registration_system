/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for configurable QR actions: add / modify / destroy rules,
 * the lifecycle, and the scan engine writing to the activity log.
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

describe('QR actions (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let organizer: string;
  let volunteer: string;
  let eventId: string;
  let otherEventId: string;
  let n = 0;

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const pass = (registrationId: string) => JSON.stringify({ registrationId });

  async function login(email: string, password: string) {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password })
      .expect(201);
    return res.body.access_token as string;
  }

  async function createEvent(title: string) {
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
        date: '2026-12-12',
        time: '09:00',
        venue: 'Test venue',
        max_capacity: 500,
        status: 'open',
      })
      .expect(201);
    return res.body.id as string;
  }

  async function seedReg(
    event: string,
    status = 'confirmed',
    checkedIn = false,
  ) {
    n += 1;
    const [att] = await db.query(
      `INSERT INTO attendees (name, email, phone, university_org)
       VALUES ($1, $2, '03001234567', 'Org') RETURNING id`,
      [`Scanner Test ${n}`, `qr-${Date.now()}-${n}@test.example`],
    );
    const [reg] = await db.query(
      `INSERT INTO registrations (attendee_id, event_id, status, checked_in)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [att.id, event, status, checkedIn],
    );
    return reg.id as string;
  }

  async function createAction(body: Record<string, unknown>, activate = true) {
    const res = await http()
      .post(`/api/admin/events/${eventId}/qr-actions`)
      .set(as(organizer))
      .send(body)
      .expect(201);
    if (activate) {
      await http()
        .post(`/api/admin/qr-actions/${res.body.id}/state`)
        .set(as(organizer))
        .send({ state: 'active' })
        .expect(200);
    }
    return res.body.id as string;
  }

  const scan = (
    actionId: string,
    registrationId: string,
    token = volunteer,
    extra = {},
  ) =>
    http()
      .post(`/api/admin/qr-actions/${actionId}/scan`)
      .set(as(token))
      .send({ qr_data: pass(registrationId), ...extra })
      .expect(200)
      .then((r) => r.body);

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
      ['qr-organizer@test.example', 'organizer'],
      ['qr-volunteer@test.example', 'volunteer'],
    ]) {
      await db.query(
        `INSERT INTO admins (email, password_hash, name, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, password_hash = EXCLUDED.password_hash`,
        [email, hash, role, role],
      );
    }
    organizer = await login('qr-organizer@test.example', 'test-pass-123');
    volunteer = await login('qr-volunteer@test.example', 'test-pass-123');

    eventId = await createEvent(`QR actions ${Date.now()}`);
    otherEventId = await createEvent(`QR other ${Date.now()}`);
  });

  afterAll(async () => {
    try {
      for (const id of [eventId, otherEventId].filter(Boolean)) {
        await db.query(`DELETE FROM registrations WHERE event_id = $1`, [id]);
        await db.query(`DELETE FROM events WHERE id = $1`, [id]);
      }
    } finally {
      await app.close();
    }
  });

  describe('add, modify, destroy', () => {
    it('creates a draft with default rules and a history entry', async () => {
      const id = await createAction(
        { name: 'Cloud booth', type: 'booth' },
        false,
      );
      const res = await http()
        .get(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Cloud booth',
        type: 'booth',
        state: 'draft',
        version: 1,
        rules: {
          max_per_attendee: 1,
          allowed_statuses: ['shortlisted', 'confirmed', 'attended'],
        },
      });
      expect(res.body.history.map((h: any) => h.change)).toEqual(['created']);
    });

    it('rejects invalid rules and invalid state moves', async () => {
      await http()
        .post(`/api/admin/events/${eventId}/qr-actions`)
        .set(as(organizer))
        .send({
          name: 'Bad',
          type: 'booth',
          rules: { allowed_statuses: ['vip'] },
        })
        .expect(400);
      const id = await createAction(
        { name: 'Draft only', type: 'custom' },
        false,
      );
      const res = await http()
        .post(`/api/admin/qr-actions/${id}/state`)
        .set(as(organizer))
        .send({ state: 'paused' })
        .expect(400);
      expect(res.body.message).toContain('Cannot go from draft to paused');
    });

    it('bumps the version on edit and records it on scans', async () => {
      const id = await createAction({ name: 'Talk A', type: 'session' });
      const reg = await seedReg(eventId);
      expect((await scan(id, reg)).action.version).toBe(1);

      const edited = await http()
        .patch(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .send({ name: 'Talk A (room 2)', rules: { max_per_attendee: 2 } })
        .expect(200);
      expect(edited.body.version).toBe(2);
      expect(edited.body.rules.max_per_attendee).toBe(2);

      const second = await scan(id, reg);
      expect(second).toMatchObject({
        result: 'accepted',
        action: { version: 2 },
      });

      const versions = await db.query(
        `SELECT action_version FROM activity_log WHERE action_id = $1 ORDER BY recorded_at`,
        [id],
      );
      expect(versions.map((v: any) => v.action_version)).toEqual([1, 2]);
    });

    it('fixes the type once scanned, refuses delete, and archives instead', async () => {
      const id = await createAction({
        name: 'Swag desk',
        type: 'swag',
        rules: { require_checked_in: false },
      });
      await scan(id, await seedReg(eventId));

      await http()
        .patch(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .send({ type: 'meal' })
        .expect(409);
      const del = await http()
        .delete(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .expect(409);
      expect(del.body.message).toContain('Archive it instead');

      await http()
        .post(`/api/admin/qr-actions/${id}/state`)
        .set(as(organizer))
        .send({ state: 'archived' })
        .expect(200);
      await http()
        .patch(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .send({ name: 'Renamed' })
        .expect(400);
      const [{ n: kept }] = await db.query(
        `SELECT count(*)::int AS n FROM activity_log WHERE action_id = $1`,
        [id],
      );
      expect(kept).toBe(1);
    });

    it('hard-deletes an action nobody has scanned', async () => {
      const id = await createAction({ name: 'Typo', type: 'custom' }, false);
      await http()
        .delete(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .expect(200);
      await http()
        .get(`/api/admin/qr-actions/${id}`)
        .set(as(organizer))
        .expect(404);
    });

    it('lets volunteers list active actions and scan, but not configure', async () => {
      await createAction({ name: 'Hidden draft', type: 'custom' }, false);
      const list = await http()
        .get(`/api/admin/events/${eventId}/qr-actions`)
        .set(as(volunteer))
        .expect(200);
      expect(list.body.every((a: any) => a.state === 'active')).toBe(true);
      await http()
        .post(`/api/admin/events/${eventId}/qr-actions`)
        .set(as(volunteer))
        .send({ name: 'Nope', type: 'booth' })
        .expect(403);
      const active = await http()
        .get('/api/admin/qr-actions/active')
        .set(as(volunteer))
        .expect(200);
      expect(active.body.length).toBeGreaterThan(0);
    });
  });

  describe('scan engine', () => {
    it('accepts once, then reports a duplicate, and logs both', async () => {
      const id = await createAction({
        name: 'Booth stamp',
        type: 'booth',
        points: 5,
      });
      const reg = await seedReg(eventId);
      const first = await scan(id, reg);
      expect(first).toMatchObject({
        result: 'accepted',
        attendee: { registration_id: reg },
        counts: { for_attendee: 1, limit_per_attendee: 1, total: 1 },
      });
      const again = await scan(id, reg);
      expect(again).toMatchObject({
        result: 'duplicate',
        reason: 'Already done',
      });

      const rows = await db.query(
        `SELECT result, actor_type, source, metadata FROM activity_log
          WHERE action_id = $1 ORDER BY recorded_at`,
        [id],
      );
      expect(rows.map((r: any) => r.result)).toEqual(['accepted', 'duplicate']);
      expect(rows[0]).toMatchObject({
        actor_type: 'admin',
        source: 'qr_scan',
        metadata: {
          action_name: 'Booth stamp',
          action_type: 'booth',
          points: 5,
        },
      });
      expect(rows[1].metadata.points).toBe(0);
    });

    it('rejects wrong event, wrong status, inactive action and restricted roles', async () => {
      const id = await createAction({
        name: 'Organizers only',
        type: 'custom',
        rules: { scanner_roles: ['organizer', 'super_admin'] },
      });
      expect((await scan(id, await seedReg(eventId))).reason).toBe(
        'Your role cannot scan this action',
      );
      expect(
        (await scan(id, await seedReg(otherEventId), organizer)).reason,
      ).toBe('Pass is for a different event');
      expect(
        (await scan(id, await seedReg(eventId, 'pending'), organizer)).reason,
      ).toBe('Registration is pending');
      await http()
        .post(`/api/admin/qr-actions/${id}/state`)
        .set(as(organizer))
        .send({ state: 'paused' })
        .expect(200);
      expect((await scan(id, await seedReg(eventId), organizer)).reason).toBe(
        'Action is paused',
      );
    });

    it('enforces prerequisites and capacity', async () => {
      const stamp = await createAction({
        name: 'Partner stamp',
        type: 'booth',
        rules: { max_per_attendee: 0 },
      });
      const game = await createAction({
        name: 'Game booth',
        type: 'raffle',
        rules: {
          capacity: 1,
          prerequisites: [{ action_id: stamp, min_count: 2 }],
        },
      });
      const a = await seedReg(eventId);
      const b = await seedReg(eventId);

      expect((await scan(game, a)).reason).toBe(
        'Needs Partner stamp 2× first (has 0)',
      );
      await scan(stamp, a);
      await scan(stamp, a);
      await scan(stamp, b);
      await scan(stamp, b);
      expect((await scan(game, a)).result).toBe('accepted');
      expect((await scan(game, b)).reason).toBe('Capacity reached');
    });

    it('replays a retried scan instead of recording it twice', async () => {
      const id = await createAction({
        name: 'Lunch',
        type: 'meal',
        rules: { require_checked_in: false },
      });
      const reg = await seedReg(eventId);
      const first = await scan(id, reg, volunteer, {
        client_scan_id: 'tap-0001-abcd',
      });
      const retry = await scan(id, reg, volunteer, {
        client_scan_id: 'tap-0001-abcd',
      });
      expect(retry).toMatchObject({
        result: 'accepted',
        replay: true,
        entry_id: first.entry_id,
      });
      const [{ n: count }] = await db.query(
        `SELECT count(*)::int AS n FROM activity_log WHERE action_id = $1`,
        [id],
      );
      expect(count).toBe(1);
    });

    it('voids a scan with a reason, keeps the original, and frees the limit', async () => {
      const id = await createAction({ name: 'Raffle entry', type: 'raffle' });
      const reg = await seedReg(eventId);
      const first = await scan(id, reg);

      await http()
        .post(`/api/admin/qr-actions/scans/${first.entry_id}/void`)
        .set(as(volunteer))
        .send({ reason: 'Wrong person scanned' })
        .expect(403);
      await http()
        .post(`/api/admin/qr-actions/scans/${first.entry_id}/void`)
        .set(as(organizer))
        .send({ reason: 'Wrong person scanned' })
        .expect(200);
      await http()
        .post(`/api/admin/qr-actions/scans/${first.entry_id}/void`)
        .set(as(organizer))
        .send({ reason: 'Again' })
        .expect(409);

      expect((await scan(id, reg)).result).toBe('accepted');
      const scans = await http()
        .get(`/api/admin/qr-actions/${id}/scans`)
        .set(as(organizer))
        .expect(200);
      expect(scans.body.map((s: any) => s.voided)).toEqual([false, true]);
    });

    it('check-in actions mark the registration attended', async () => {
      const id = await createAction({ name: 'Main gate', type: 'check_in' });
      const reg = await seedReg(eventId, 'confirmed', false);
      const res = await scan(id, reg);
      expect(res).toMatchObject({
        result: 'accepted',
        attendee: { status: 'attended' },
        checkin: { status: 'attended' },
      });
      const [row] = await db.query(
        `SELECT status, checked_in FROM registrations WHERE id = $1`,
        [reg],
      );
      expect(row).toEqual({ status: 'attended', checked_in: true });
    });

    it('refuses something that is not a pass', async () => {
      const id = await createAction({ name: 'Any', type: 'custom' });
      await http()
        .post(`/api/admin/qr-actions/${id}/scan`)
        .set(as(volunteer))
        .send({ qr_data: 'https://example.com/not-a-pass' })
        .expect(400);
    });
  });
});

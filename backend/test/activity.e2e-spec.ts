/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for the append-only activity log: entries written by the
 * real flows, the append-only trigger, and the backfill migration.
 *
 * Boots the real AppModule against a throwaway Postgres database, the same
 * way credits.e2e-spec.ts does (same env defaults).
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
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
const {
  ACTIVITY_BACKFILL_STATEMENTS,
} = require('../src/migrations/1754400000000-ActivityLog');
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

describe('Activity log (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let token: string;
  let adminId: string;
  let eventId: string;
  const createdEventIds: string[] = [];
  let n = 0;

  const http = () => request(app.getHttpServer());
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

  const register = async () => {
    n += 1;
    const res = await http()
      .post('/api/registrations')
      .send({
        name: `Activity ${n}`,
        email: `activity-${Date.now()}-${n}@test.example`,
        phone: '03001234567',
        university_org: 'Test Org',
        linkedin: 'https://linkedin.com/in/test',
        cnic: '4210112345671',
        gender: 'Prefer not to say',
        best_describes_you: 'Young Professional',
        motivation: 'To learn.',
        event_id: eventId,
      })
      .expect(201);
    return res.body as { id: string; attendee_id: string };
  };

  const entries = (registrationId: string) =>
    db.query(
      `SELECT kind, result, reason, actor_type, actor_id, source, metadata
         FROM activity_log WHERE registration_id = $1
        ORDER BY recorded_at, occurred_at`,
      [registrationId],
    );

  const createEvent = async (title: string) => {
    const [type] = await db.query(
      `SELECT id FROM event_types WHERE slug = 'talks'`,
    );
    const res = await auth(http().post('/api/admin/events'))
      .send({
        event_type_id: type.id,
        title,
        description: 'Test event',
        date: '2026-12-12',
        time: '09:00',
        venue: 'Test venue',
        max_capacity: 100,
        status: 'open',
      })
      .expect(201);
    createdEventIds.push(res.body.id);
    return res.body.id as string;
  };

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

    const login = await http()
      .post('/api/auth/login')
      .send({ email: 'super@test.example', password: 'super-pass-123' })
      .expect(201);
    token = login.body.access_token;
    adminId = (
      await db.query(`SELECT id FROM admins WHERE email = $1`, [
        'super@test.example',
      ])
    )[0].id;

    eventId = await createEvent(`Activity test ${Date.now()}`);
  });

  afterAll(async () => {
    try {
      for (const id of createdEventIds) {
        // Activity rows cascade from registrations and events.
        await db.query(`DELETE FROM registrations WHERE event_id = $1`, [id]);
        await db.query(
          `DELETE FROM exception_requests WHERE requested_event_id = $1`,
          [id],
        );
        await db.query(`DELETE FROM events WHERE id = $1`, [id]);
      }
    } finally {
      await app.close();
    }
  });

  it('records a public registration as the attendee', async () => {
    const reg = await register();
    const rows = await entries(reg.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'registration.created',
      result: 'accepted',
      actor_type: 'attendee',
      actor_id: null,
      source: 'public_form',
    });
    expect(rows[0].metadata).toMatchObject({ registration_mode: 'individual' });
  });

  it('follows a registration through status, refused acknowledgement, scans, desk and delete', async () => {
    const reg = await register();

    await auth(http().patch(`/api/admin/registrations/${reg.id}/status`))
      .send({ status: 'confirmed' })
      .expect(200);

    // Acknowledging is only for shortlisted registrations: refused, and logged.
    await http().get(`/api/registrations/${reg.id}/acknowledge`).expect(302);

    await auth(http().patch(`/api/admin/qr-scan/${reg.id}/attend`)).expect(200);
    await auth(http().patch(`/api/admin/qr-scan/${reg.id}/attend`)).expect(200);
    await auth(http().patch(`/api/admin/checkin/${reg.id}/toggle`)).expect(200);
    await auth(http().delete(`/api/admin/registrations/${reg.id}`)).expect(200);

    const rows = await entries(reg.id);
    expect(rows.map((r: any) => [r.kind, r.result])).toEqual([
      ['registration.created', 'accepted'],
      ['registration.status_changed', 'accepted'],
      ['registration.acknowledged', 'rejected'],
      ['registration.status_changed', 'accepted'],
      ['checkin.checked_in', 'accepted'],
      ['checkin.checked_in', 'duplicate'],
      ['checkin.undone', 'accepted'],
      ['registration.deleted', 'accepted'],
    ]);
    expect(rows[1]).toMatchObject({
      actor_type: 'admin',
      actor_id: adminId,
      source: 'admin_panel',
      metadata: { from: 'pending', to: 'confirmed' },
    });
    expect(rows[2].reason).toContain('not shortlisted');
    expect(rows[3]).toMatchObject({
      source: 'qr_scan',
      metadata: { from: 'confirmed', to: 'attended' },
    });
    expect(rows[6]).toMatchObject({ source: 'desk', actor_id: adminId });
  });

  it('logs bulk status changes per registration', async () => {
    const a = await register();
    const b = await register();
    await auth(http().patch('/api/admin/registrations/bulk-status'))
      .send({ ids: [a.id, b.id], status: 'rejected' })
      .expect(200);
    for (const reg of [a, b]) {
      const rows = await entries(reg.id);
      expect(rows[1]).toMatchObject({
        kind: 'registration.status_changed',
        actor_id: adminId,
        metadata: { from: 'pending', to: 'rejected' },
      });
    }
  });

  it('rejects updates and direct deletes, but lets parent deletes cascade', async () => {
    const reg = await register();
    await expect(
      db.query(
        `UPDATE activity_log SET result = 'rejected' WHERE registration_id = $1`,
        [reg.id],
      ),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.query(`DELETE FROM activity_log WHERE registration_id = $1`, [reg.id]),
    ).rejects.toThrow(/append-only/);
    expect(await entries(reg.id)).toHaveLength(1);

    await db.query(`DELETE FROM registrations WHERE id = $1`, [reg.id]);
    expect(await entries(reg.id)).toHaveLength(0);
  });

  it('backfills history that predates the log, and running it twice adds nothing', async () => {
    const legacyEvent = await createEvent(`Legacy ${Date.now()}`);
    const [att] = await db.query(
      `INSERT INTO attendees (name, email, phone, university_org)
       VALUES ('Legacy Person', $1, '03001234567', 'Old Org') RETURNING id`,
      [`legacy-${Date.now()}@test.example`],
    );
    const [reg] = await db.query(
      `INSERT INTO registrations
         (attendee_id, event_id, status, checked_in, checked_in_at, registered_at,
          acknowledged, deleted_at, deleted_by)
       VALUES ($1, $2, 'attended', true, '2026-04-12 10:02:00', '2026-04-01 08:00:00',
               true, '2026-05-01 12:00:00', $3)
       RETURNING id`,
      [att.id, legacyEvent, adminId],
    );
    await db.query(
      `INSERT INTO exception_requests (attendee_id, requested_event_id, reason, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, 'Second workshop please', 'rejected', 'not-a-uuid', '2026-04-03 09:00:00')`,
      [att.id, legacyEvent],
    );

    const run = async () => {
      for (const sql of ACTIVITY_BACKFILL_STATEMENTS) await db.query(sql);
    };
    const forAttendee = () =>
      db.query(
        `SELECT kind, result, actor_type, actor_id, source, metadata, occurred_at
           FROM activity_log WHERE attendee_id = $1 ORDER BY kind`,
        [att.id],
      );

    await run();
    const first = await forAttendee();
    expect(first.map((r: any) => r.kind)).toEqual([
      'checkin.checked_in',
      'exception.rejected',
      'exception.submitted',
      'registration.created',
      'registration.deleted',
      'registration.status_at_backfill',
    ]);
    expect(first.every((r: any) => r.source === 'backfill')).toBe(true);

    const byKind = Object.fromEntries(first.map((r: any) => [r.kind, r]));
    expect(byKind['registration.status_at_backfill']).toMatchObject({
      result: 'info',
      metadata: { status: 'attended', acknowledged: true, checked_in: true },
    });
    expect(byKind['registration.deleted']).toMatchObject({
      actor_type: 'admin',
      actor_id: adminId,
    });
    // reviewed_by was not a uuid, so no actor id rather than a failed cast.
    expect(byKind['exception.rejected'].actor_id).toBeNull();
    expect(
      new Date(byKind['checkin.checked_in'].occurred_at).getTime(),
    ).toBeLessThan(
      new Date(byKind['registration.deleted'].occurred_at).getTime(),
    );

    await run();
    expect(await forAttendee()).toHaveLength(first.length);
    expect(reg.id).toBeTruthy();

    await db.query(`DELETE FROM exception_requests WHERE attendee_id = $1`, [
      att.id,
    ]);
  });
});

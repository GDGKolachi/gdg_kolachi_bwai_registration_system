/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for the after-event email (feedback form + community link)
 * sent in bulk from the registrations screen.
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

/* eslint-disable @typescript-eslint/no-require-imports */
const { EmailService } = require('../src/email/email.service');
/* eslint-enable @typescript-eslint/no-require-imports */

describe('After-event email (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let token: string;
  let eventId: string;
  const ids: string[] = [];
  const outbox: any[] = [];
  const links = {
    feedback_url: 'https://forms.example.com/feedback',
    community_url: 'https://community.example.com/join',
    community_label: 'Join the GTM Community',
  };

  const post = (body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post(`/api/admin/events/${eventId}/post-event-email`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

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

    // No Resend key in tests: capture what would be sent instead.
    app.get(EmailService).resend = {
      batch: {
        send: (messages: any[]) => {
          outbox.push(...messages);
          return Promise.resolve({ error: null });
        },
      },
    };

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'super@test.example', password: 'super-pass-123' })
      .expect(201);
    token = login.body.access_token;

    const types = await db.query(
      `SELECT id FROM event_types WHERE slug = 'talks'`,
    );
    const created = await request(app.getHttpServer())
      .post('/api/admin/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        event_type_id: types[0].id,
        title: `After-event test ${Date.now()}`,
        description: 'Test event',
        date: '2026-12-12',
        time: '09:00',
        venue: 'Test venue',
        max_capacity: 100,
        status: 'open',
      })
      .expect(201);
    eventId = created.body.id;

    for (let i = 0; i < 4; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/registrations')
        .send({
          name: `Guest ${i}`,
          email: `after-${Date.now()}-${i}@test.example`,
          phone: '03001234567',
          university_org: 'Test Org',
          linkedin: 'https://linkedin.com/in/test',
          cnic: `421011234567${i}`,
          gender: 'Prefer not to say',
          best_describes_you: 'Young Professional',
          motivation: 'To learn.',
          event_id: eventId,
        })
        .expect(201);
      ids.push(res.body.id);
    }
    // 0 and 1 came, 2 was confirmed but did not come, 3 stayed pending.
    await db.query(
      `UPDATE registrations SET status = 'attended', checked_in = true WHERE id = ANY($1)`,
      [[ids[0], ids[1]]],
    );
    await db.query(
      `UPDATE registrations SET status = 'confirmed' WHERE id = $1`,
      [ids[2]],
    );
  });

  afterAll(async () => {
    try {
      if (eventId) {
        await db.query(`DELETE FROM registrations WHERE event_id = $1`, [
          eventId,
        ]);
        await db.query(`DELETE FROM events WHERE id = $1`, [eventId]);
      }
    } finally {
      await app.close();
    }
  });

  it('needs sign-in, and a valid https feedback link before it sends', async () => {
    await request(app.getHttpServer())
      .post(`/api/admin/events/${eventId}/post-event-email`)
      .send(links)
      .expect(401);
    await post({}).expect(400);
    await post({ feedback_url: 'not a link' }).expect(400);
    await post({ feedback_url: 'http://forms.example.com/x' }).expect(400);
    await post({ ...links, community_url: 'ftp://x' }).expect(400);
    await post({ ...links, audience: 'selected' }).expect(400);
    expect(outbox).toHaveLength(0);
  });

  it('counts recipients on a dry run without sending', async () => {
    const all = await post({ dry_run: true }).expect(201);
    expect(all.body).toMatchObject({
      matching: 2,
      already_sent: 0,
      recipients: 2,
    });
    const picked = await post({
      dry_run: true,
      audience: 'selected',
      ids,
    }).expect(201);
    // The pending registration is not eligible.
    expect(picked.body).toMatchObject({ matching: 3, recipients: 3 });
    expect(outbox).toHaveLength(0);
  });

  it('sends a test copy to one address and marks nobody', async () => {
    const res = await post({ ...links, test_email: 'me@test.example' }).expect(
      201,
    );
    expect(res.body).toMatchObject({ test: true, sent: 1 });
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toEqual(['me@test.example']);
    expect(outbox[0].html).toContain('https://forms.example.com/feedback');
    expect(outbox[0].html).toContain('https://community.example.com/join');
    expect(outbox[0].html).toContain('Join the GTM Community');
    const rows = await db.query(
      `SELECT count(*)::int AS n FROM registrations WHERE event_id = $1 AND post_event_email_sent_at IS NOT NULL`,
      [eventId],
    );
    expect(rows[0].n).toBe(0);
    outbox.length = 0;
  });

  it('sends to everyone who checked in once, and skips them on a second run', async () => {
    const first = await post(links).expect(201);
    expect(first.body).toMatchObject({ sent: 2, failed: 0 });
    expect(outbox).toHaveLength(2);
    expect(outbox[0].subject).toContain('Thank you for attending');

    const again = await post(links).expect(201);
    expect(again.body).toMatchObject({ sent: 0, already_sent: 2 });
    expect(outbox).toHaveLength(2);

    // The confirmed no-show only gets it when picked explicitly.
    const picked = await post({ ...links, audience: 'selected', ids }).expect(
      201,
    );
    expect(picked.body).toMatchObject({ sent: 1, already_sent: 2 });
    expect(outbox).toHaveLength(3);

    const resend = await post({ ...links, resend: true }).expect(201);
    expect(resend.body).toMatchObject({ sent: 2 });
    expect(outbox).toHaveLength(5);
  });

  it('leaves the community block out when no community link is given', async () => {
    outbox.length = 0;
    await post({
      feedback_url: links.feedback_url,
      test_email: 'me@test.example',
    }).expect(201);
    expect(outbox[0].html).not.toContain('community.example.com');
  });
});

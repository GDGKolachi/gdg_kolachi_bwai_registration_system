/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for the per-event registration form settings: the hiring
 * assessment, the motivation label and the page theme.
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

const ASSESSMENT = {
  enabled: true,
  partner_name: 'Acme Hiring',
  questions: [
    {
      id: 'idea',
      type: 'choice',
      label: 'Whose idea was it?',
      options: [
        { label: 'Someone handed me a spec.', points: 0 },
        { label: 'I proposed it.', points: 1 },
      ],
    },
    {
      id: 'worked',
      type: 'choice',
      label: 'How did you know it worked?',
      options: [
        { label: 'I checked the numbers myself.', points: 1 },
        { label: 'I never found out.', points: 0 },
      ],
    },
    { id: 'problem', type: 'text', label: 'What problem was it solving?' },
  ],
};

describe('Per-event registration form: hiring assessment (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let token: string;
  let talksTypeId: string;
  let eventId: string;
  let n = 0;

  const attendee = (overrides: Record<string, unknown> = {}) => {
    n += 1;
    return {
      name: `Attendee ${n}`,
      email: `assess-${Date.now()}-${n}@test.example`,
      phone: '03001234567',
      university_org: 'Test Org',
      linkedin: 'https://linkedin.com/in/test',
      cnic: '4210112345671',
      gender: 'Prefer not to say',
      best_describes_you: 'Young Professional',
      motivation: 'To learn.',
      event_id: eventId,
      ...overrides,
    };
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

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'super@test.example', password: 'super-pass-123' })
      .expect(201);
    token = login.body.access_token;

    const types = await db.query(
      `SELECT id FROM event_types WHERE slug = 'talks'`,
    );
    talksTypeId = types[0].id;

    const created = await request(app.getHttpServer())
      .post('/api/admin/events')
      .set('Authorization', `Bearer ${token}`)
      .send({
        event_type_id: talksTypeId,
        title: `Assessment test ${Date.now()}`,
        description: 'Test event',
        date: '2026-12-12',
        time: '09:00',
        venue: 'Test venue',
        max_capacity: 100,
        status: 'open',
        motivation_label: '  Why do you want to attend this conference?  ',
        form_theme: 'devfest-2026',
        assessment: ASSESSMENT,
      })
      .expect(201);
    eventId = created.body.id;
  });

  afterAll(async () => {
    try {
      if (eventId) {
        // Responses cascade from registrations; registrations do not cascade from events.
        await db.query(`DELETE FROM registrations WHERE event_id = $1`, [
          eventId,
        ]);
        await db.query(`DELETE FROM events WHERE id = $1`, [eventId]);
      }
    } finally {
      await app.close();
    }
  });

  it('stores the form settings and hides scoring points from the public event', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/events/${eventId}`)
      .expect(200);
    expect(res.body.motivation_label).toBe(
      'Why do you want to attend this conference?',
    );
    expect(res.body.form_theme).toBe('devfest-2026');
    expect(JSON.stringify(res.body.assessment)).not.toContain('points');
    expect(res.body.assessment.questions[0].options).toEqual([
      'Someone handed me a spec.',
      'I proposed it.',
    ]);
    expect(res.body.assessment.consent_text).toContain('Acme Hiring');

    const list = await request(app.getHttpServer())
      .get('/api/events')
      .expect(200);
    const listed = list.body.find((e: any) => e.id === eventId);
    expect(JSON.stringify(listed.assessment)).not.toContain('points');
  });

  it('rejects an unknown page theme and a broken assessment', async () => {
    await request(app.getHttpServer())
      .patch(`/api/admin/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ form_theme: 'neon' })
      .expect(400);
    await request(app.getHttpServer())
      .patch(`/api/admin/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ assessment: { enabled: true, questions: [] } })
      .expect(400);
  });

  it('registers normally when the attendee skips the hiring option', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/registrations')
      .send(attendee())
      .expect(201);
    const rows = await db.query(
      `SELECT 1 FROM assessment_responses WHERE registration_id = $1`,
      [res.body.id],
    );
    expect(rows).toHaveLength(0);
  });

  it('requires consent and complete, valid answers when the attendee opts in', async () => {
    const answers = {
      idea: 'I proposed it.',
      worked: 'I checked the numbers myself.',
      problem: 'Slow checkout',
    };
    const noConsent = attendee({ assessment: { answers, consent: false } });
    await request(app.getHttpServer())
      .post('/api/registrations')
      .send(noConsent)
      .expect(400);

    const missing = attendee({
      assessment: { answers: { idea: 'I proposed it.' }, consent: true },
    });
    await request(app.getHttpServer())
      .post('/api/registrations')
      .send(missing)
      .expect(400);

    const invalid = attendee({
      assessment: { answers: { ...answers, idea: 'Made up' }, consent: true },
    });
    await request(app.getHttpServer())
      .post('/api/registrations')
      .send(invalid)
      .expect(400);

    // None of the rejected attempts left a registration behind.
    const left = await db.query(
      `SELECT 1 FROM registrations r JOIN attendees a ON a.id = r.attendee_id
       WHERE r.event_id = $1 AND a.email = ANY($2)`,
      [eventId, [noConsent.email, missing.email, invalid.email]],
    );
    expect(left).toHaveLength(0);
  });

  it('saves and scores the answers, and lists them best score first for admins', async () => {
    const strong = await request(app.getHttpServer())
      .post('/api/registrations')
      .send(
        attendee({
          name: 'Strong Candidate',
          assessment: {
            answers: {
              idea: 'I proposed it.',
              worked: 'I checked the numbers myself.',
              problem: 'Slow checkout',
            },
            consent: true,
          },
        }),
      )
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/registrations')
      .send(
        attendee({
          name: 'Weak Candidate',
          assessment: {
            answers: {
              idea: 'Someone handed me a spec.',
              worked: 'I never found out.',
              problem: 'Not sure',
            },
            consent: true,
          },
        }),
      )
      .expect(201);

    const rows = await db.query(
      `SELECT score, max_score, consent, answers FROM assessment_responses WHERE registration_id = $1`,
      [strong.body.id],
    );
    expect(rows[0]).toMatchObject({ score: 2, max_score: 2, consent: true });
    expect(rows[0].answers.problem).toBe('Slow checkout');

    await request(app.getHttpServer())
      .get(`/api/admin/events/${eventId}/assessment-responses`)
      .expect(401);

    const list = await request(app.getHttpServer())
      .get(`/api/admin/events/${eventId}/assessment-responses`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(list.body.responses.map((r: any) => r.name)).toEqual([
      'Strong Candidate',
      'Weak Candidate',
    ]);
    expect(list.body.responses[0]).toMatchObject({ score: 2, max_score: 2 });
    expect(list.body.questions).toHaveLength(3);

    const csv = await request(app.getHttpServer())
      .get(`/api/admin/registrations/export?event_id=${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(csv.text.split('\n')[0]).toContain(
      'Motivation,Extra Answers,Hiring Score,Hiring Answers,Status',
    );
    expect(csv.text).toContain('"2/2"');
  });

  it("requires the event's extra questions from every registrant and stores the answers", async () => {
    const extra = [
      {
        id: 'cross_border',
        label: 'Do you currently receive cross-border payments?',
        options: ['Yes', 'No, but I expect to in the future', 'No'],
      },
    ];
    await request(app.getHttpServer())
      .patch(`/api/admin/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ extra_questions: extra })
      .expect(200);
    const pub = await request(app.getHttpServer())
      .get(`/api/events/${eventId}`)
      .expect(200);
    expect(pub.body.extra_questions).toEqual(extra);

    await request(app.getHttpServer())
      .post('/api/registrations')
      .send(attendee())
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/registrations')
      .send(attendee({ extra_answers: { cross_border: 'Sometimes' } }))
      .expect(400);
    const ok = await request(app.getHttpServer())
      .post('/api/registrations')
      .send(
        attendee({
          name: 'Extra Answerer',
          extra_answers: { cross_border: 'Yes' },
        }),
      )
      .expect(201);
    const rows = await db.query(
      `SELECT extra_answers FROM registrations WHERE id = $1`,
      [ok.body.id],
    );
    expect(rows[0].extra_answers).toEqual({ cross_border: 'Yes' });

    const csv = await request(app.getHttpServer())
      .get(`/api/admin/registrations/export?event_id=${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(csv.text.split('\n')[0]).toContain(
      'Motivation,Extra Answers,Hiring Score',
    );
    expect(csv.text).toContain(
      'Do you currently receive cross-border payments? Yes',
    );

    await request(app.getHttpServer())
      .patch(`/api/admin/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ extra_questions: [] })
      .expect(200);
  });

  it('ignores a submitted assessment once the event turns the option off', async () => {
    await request(app.getHttpServer())
      .patch(`/api/admin/events/${eventId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ assessment: null })
      .expect(200);
    const pub = await request(app.getHttpServer())
      .get(`/api/events/${eventId}`)
      .expect(200);
    expect(pub.body.assessment).toBeNull();

    const res = await request(app.getHttpServer())
      .post('/api/registrations')
      .send(attendee({ assessment: { answers: { idea: 'x' }, consent: true } }))
      .expect(201);
    const rows = await db.query(
      `SELECT 1 FROM assessment_responses WHERE registration_id = $1`,
      [res.body.id],
    );
    expect(rows).toHaveLength(0);
  });
});

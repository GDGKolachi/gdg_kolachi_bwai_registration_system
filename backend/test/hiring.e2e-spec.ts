/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- raw SQL rows and supertest bodies are untyped */
/**
 * End-to-end tests for the candidates sheet and the Hiring partner role: what
 * the account may open, what the sheet leaves out, and that decisions and
 * notes belong to the reviewer who made them.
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
    { id: 'problem', type: 'text', label: 'What problem was it solving?' },
    {
      id: 'worked',
      type: 'choice',
      label: 'How did you know it worked?',
      options: [
        { label: 'I checked the numbers myself.', points: 1 },
        { label: 'I never found out.', points: 0 },
      ],
    },
  ],
};

const STRONG = {
  idea: 'I proposed it.',
  problem: 'Refunds took days.',
  worked: 'I checked the numbers myself.',
};
const WEAK = {
  idea: 'Someone handed me a spec.',
  problem: 'A weekly report.',
  worked: 'I never found out.',
};

describe('Candidates sheet and the Hiring partner role (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let superToken: string;
  let partner: string;
  let organizer: string;
  let volunteer: string;
  let partnerId: string;
  const events: Record<string, string> = {};
  const unique = `${Date.now()}`;
  const emails = {
    partner: `hire-partner-${unique}@test.example`,
    organizer: `hire-organizer-${unique}@test.example`,
    volunteer: `hire-volunteer-${unique}@test.example`,
  };
  const strongEmail = `strong-${unique}@test.example`;
  const inAYear = new Date(Date.now() + 365 * 86_400_000).toISOString();

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function login(email: string, password = 'test-pass-123') {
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
      .set(as(superToken))
      .send({
        event_type_id: type.id,
        title,
        description: 'Test event',
        date: '2099-12-12',
        time: '09:00',
        venue: 'Test venue',
        max_capacity: 100,
        status: 'open',
        assessment: ASSESSMENT,
      })
      .expect(201);
    return res.body.id as string;
  }

  async function register(
    eventId: string,
    name: string,
    email: string,
    answers: Record<string, string> | null,
  ) {
    const res = await http()
      .post('/api/registrations')
      .send({
        name,
        email,
        phone: '03009998877',
        university_org: 'Test Org',
        linkedin: 'https://linkedin.com/in/test',
        github: 'https://github.com/test',
        cnic: '4210155555551',
        gender: 'Prefer not to say',
        best_describes_you: 'Young Professional',
        motivation: 'To learn.',
        event_id: eventId,
        ...(answers ? { assessment: { answers, consent: true } } : {}),
      })
      .expect(201);
    return res.body.id as string;
  }

  const createUser = (body: Record<string, unknown>) =>
    http().post('/api/admin/users').set(as(superToken)).send(body);

  const sheet = (token: string, eventId: string) =>
    http().get(`/api/admin/hiring/events/${eventId}/candidates`).set(as(token));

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

    superToken = await login('super@test.example', 'super-pass-123');
    events.mine = await createEvent(`Hiring mine ${unique}`);
    events.other = await createEvent(`Hiring other ${unique}`);

    // Registered weak-first, so score order (not arrival order) is what sorts.
    await register(
      events.mine,
      'Weak Candidate',
      `weak-${unique}@test.example`,
      WEAK,
    );
    await register(events.mine, 'Strong Candidate', strongEmail, STRONG);
    await register(
      events.mine,
      'No Hiring Block',
      `plain-${unique}@test.example`,
      null,
    );
    const removed = await register(
      events.mine,
      'Removed Candidate',
      `removed-${unique}@test.example`,
      STRONG,
    );
    await http()
      .delete(`/api/admin/registrations/${removed}`)
      .set(as(superToken))
      .expect(200);
    await register(
      events.other,
      'Other Event Candidate',
      `other-${unique}@test.example`,
      STRONG,
    );

    for (const role of ['organizer', 'volunteer'] as const) {
      await createUser({
        name: `Hire ${role}`,
        email: emails[role],
        password: 'test-pass-123',
        role,
      }).expect(201);
    }
    organizer = await login(emails.organizer);
    volunteer = await login(emails.volunteer);
  });

  afterAll(async () => {
    try {
      const ids = Object.values(events);
      if (ids.length) {
        // Reviews cascade from responses, responses from registrations.
        await db.query(`DELETE FROM registrations WHERE event_id = ANY($1)`, [
          ids,
        ]);
        await db.query(`DELETE FROM events WHERE id = ANY($1)`, [ids]);
      }
      await db.query(`DELETE FROM admins WHERE email = ANY($1)`, [
        Object.values(emails),
      ]);
    } finally {
      await app.close();
    }
  });

  describe('creating the account', () => {
    const base = () => ({
      name: 'Acme Recruiter',
      email: emails.partner,
      password: 'test-pass-123',
      role: 'hiring_partner',
    });

    it('refuses a hiring partner with no events', async () => {
      const res = await createUser({
        ...base(),
        access_expires_at: inAYear,
      }).expect(400);
      expect(res.body.message).toMatch(/at least one event/i);
    });

    it('refuses a hiring partner with no end date', async () => {
      const res = await createUser({
        ...base(),
        event_ids: [events.mine],
      }).expect(400);
      expect(res.body.message).toMatch(/end date/i);
    });

    it('creates one with both, holding only the candidates permission', async () => {
      const res = await createUser({
        ...base(),
        event_ids: [events.mine],
        access_expires_at: inAYear,
      }).expect(201);
      expect(res.body.role).toBe('hiring_partner');
      expect(res.body.permissions).toEqual(['hiring.view']);
      expect(res.body.event_ids).toEqual([events.mine]);
      partnerId = res.body.id;
      partner = await login(emails.partner);
    });

    it('refuses to take the events or the end date away afterwards', async () => {
      await http()
        .patch(`/api/admin/users/${partnerId}`)
        .set(as(superToken))
        .send({ event_ids: null })
        .expect(400);
      await http()
        .patch(`/api/admin/users/${partnerId}`)
        .set(as(superToken))
        .send({ access_expires_at: null })
        .expect(400);
    });
  });

  describe('what a hiring partner can open', () => {
    it('lists only their own events', async () => {
      const res = await http()
        .get('/api/admin/hiring/events')
        .set(as(partner))
        .expect(200);
      expect(res.body).toEqual([
        {
          id: events.mine,
          title: `Hiring mine ${unique}`,
          date: '2099-12-12',
          partner_name: 'Acme Hiring',
          candidates: 2,
        },
      ]);
    });

    it('is refused another event’s candidates', async () => {
      await sheet(partner, events.other).expect(403);
    });

    it('is refused every other part of the panel', async () => {
      const paths = [
        '/api/admin/stats',
        '/api/admin/events',
        `/api/admin/registrations?event_id=${events.mine}`,
        `/api/admin/registrations/export?event_id=${events.mine}`,
        `/api/admin/events/${events.mine}/assessment-responses`,
        `/api/admin/checkin/search?event_id=${events.mine}&q=`,
        '/api/admin/attendees',
        `/api/admin/events/${events.mine}/teams`,
        '/api/admin/users',
      ];
      for (const path of paths) {
        const res = await http().get(path).set(as(partner));
        expect([path, res.status]).toEqual([path, 403]);
      }
    });

    it('is signed out once the access ends', async () => {
      await db.query(
        `UPDATE admins SET access_expires_at = now() - interval '1 minute' WHERE id = $1`,
        [partnerId],
      );
      await sheet(partner, events.mine).expect(401);
      await db.query(`UPDATE admins SET access_expires_at = $2 WHERE id = $1`, [
        partnerId,
        inAYear,
      ]);
      await sheet(partner, events.mine).expect(200);
    });

    it('sees nothing if the account somehow has no events', async () => {
      await db.query(`UPDATE admins SET event_ids = NULL WHERE id = $1`, [
        partnerId,
      ]);
      await sheet(partner, events.mine).expect(403);
      const list = await http()
        .get('/api/admin/hiring/events')
        .set(as(partner))
        .expect(200);
      expect(list.body).toEqual([]);
      await db.query(`UPDATE admins SET event_ids = $2 WHERE id = $1`, [
        partnerId,
        [events.mine],
      ]);
    });
  });

  describe('the sheet', () => {
    it('lists consenting candidates, best score first, with the points behind each answer', async () => {
      const res = await sheet(partner, events.mine).expect(200);
      expect(res.body.event.title).toBe(`Hiring mine ${unique}`);
      expect(res.body.partner_name).toBe('Acme Hiring');
      expect(res.body.max_score).toBe(2);

      // How the score is made up: every option with its points.
      expect(res.body.scoring.custom).toBe(false);
      expect(res.body.scoring.questions.map((q: any) => q.id)).toEqual([
        'idea',
        'problem',
        'worked',
      ]);
      expect(res.body.scoring.questions[0].options).toEqual([
        { label: 'Someone handed me a spec.', points: 0, event_points: 0 },
        { label: 'I proposed it.', points: 1, event_points: 1 },
      ]);
      expect(res.body.scoring.questions[1].options).toEqual([]);

      // Neither the removed registration nor the one without the hiring block.
      expect(res.body.candidates.map((c: any) => c.name)).toEqual([
        'Strong Candidate',
        'Weak Candidate',
      ]);
      const [strong, weak] = res.body.candidates;
      expect(strong).toMatchObject({
        organization: 'Test Org',
        linkedin: 'https://linkedin.com/in/test',
        github: 'https://github.com/test',
        checked_in: false,
        score: 2,
        max_score: 2,
        decision: 'none',
        note: '',
      });
      expect(strong.answers).toEqual([
        { question_id: 'idea', text: 'I proposed it.', points: 1 },
        { question_id: 'problem', text: 'Refunds took days.', points: 0 },
        {
          question_id: 'worked',
          text: 'I checked the numbers myself.',
          points: 1,
        },
      ]);
      expect(weak.score).toBe(0);
      expect(weak.answers.every((a: any) => a.points === 0)).toBe(true);
    });

    it('carries no contact details', async () => {
      const res = await sheet(partner, events.mine).expect(200);
      const body = JSON.stringify(res.body);
      expect(body).not.toContain(strongEmail);
      expect(body).not.toContain('03009998877');
      expect(body).not.toContain('4210155555551');
      expect(Object.keys(res.body.candidates[0]).sort()).toEqual([
        'answers',
        'checked_in',
        'decision',
        'github',
        'id',
        'linkedin',
        'max_score',
        'name',
        'note',
        'organization',
        'reviewed_at',
        'score',
      ]);
    });

    it('shows who is checked in', async () => {
      const [reg] = await db.query(
        `SELECT r.id FROM registrations r JOIN attendees a ON a.id = r.attendee_id WHERE a.email = $1`,
        [strongEmail],
      );
      await http()
        .patch(`/api/admin/checkin/${reg.id}/toggle`)
        .set(as(superToken))
        .expect(200);
      const res = await sheet(partner, events.mine).expect(200);
      expect(res.body.candidates.map((c: any) => c.checked_in)).toEqual([
        true,
        false,
      ]);
    });

    it('is open to organizers and closed to volunteers', async () => {
      await sheet(organizer, events.mine).expect(200);
      await sheet(organizer, events.other).expect(200);
      await sheet(volunteer, events.mine).expect(403);
      await http()
        .get('/api/admin/hiring/events')
        .set(as(volunteer))
        .expect(403);
    });
  });

  describe('the reviewer\u2019s own scoring', () => {
    const setScoring = (token: string, eventId: string, points: unknown) =>
      http()
        .patch(`/api/admin/hiring/events/${eventId}/scoring`)
        .set(as(token))
        .send({ points });
    const names = (res: any) => res.body.candidates.map((c: any) => c.name);

    afterAll(async () => {
      await setScoring(partner, events.mine, null).expect(200);
    });

    it('rescores and reorders the sheet for that reviewer only', async () => {
      // This partner values the opposite answers: the weak candidate now leads.
      const saved = await setScoring(partner, events.mine, {
        idea: { 'Someone handed me a spec.': 5, 'I proposed it.': 0 },
        worked: { 'I never found out.': 3 },
      }).expect(200);
      expect(saved.body.custom).toBe(true);
      expect(saved.body.max_score).toBe(8);
      expect(saved.body.questions[0].options).toEqual([
        { label: 'Someone handed me a spec.', points: 5, event_points: 0 },
        { label: 'I proposed it.', points: 0, event_points: 1 },
      ]);

      const mine = await sheet(partner, events.mine).expect(200);
      expect(mine.body.scoring.custom).toBe(true);
      expect(mine.body.max_score).toBe(8);
      expect(names(mine)).toEqual(['Weak Candidate', 'Strong Candidate']);
      expect(mine.body.candidates.map((c: any) => c.score)).toEqual([8, 1]);
      expect(mine.body.candidates[0].answers[0]).toEqual({
        question_id: 'idea',
        text: 'Someone handed me a spec.',
        points: 5,
      });

      // Another reviewer, and the event itself, are untouched.
      const theirs = await sheet(organizer, events.mine).expect(200);
      expect(theirs.body.scoring.custom).toBe(false);
      expect(names(theirs)).toEqual(['Strong Candidate', 'Weak Candidate']);
      expect(theirs.body.candidates.map((c: any) => c.score)).toEqual([2, 0]);
      const [event] = await db.query(
        `SELECT assessment FROM events WHERE id = $1`,
        [events.mine],
      );
      expect(event.assessment.questions[0].options).toEqual(
        ASSESSMENT.questions[0].options,
      );
      const stored = await db.query(
        `SELECT score FROM assessment_responses WHERE event_id = $1 ORDER BY score DESC`,
        [events.mine],
      );
      expect(stored.map((r: any) => r.score)).toEqual([2, 2, 0]);
    });

    it('stores only what differs, and nothing once it matches the event again', async () => {
      const count = async () =>
        (
          await db.query(
            `SELECT count(*)::int AS n FROM hiring_scoring WHERE admin_id = $1`,
            [partnerId],
          )
        )[0].n;
      const [row] = await db.query(
        `SELECT points FROM hiring_scoring WHERE admin_id = $1 AND event_id = $2`,
        [partnerId, events.mine],
      );
      expect(row.points).toEqual({
        idea: { 'Someone handed me a spec.': 5, 'I proposed it.': 0 },
        worked: { 'I never found out.': 3 },
      });

      const same = await setScoring(partner, events.mine, {
        idea: { 'Someone handed me a spec.': 0, 'I proposed it.': 1 },
      }).expect(200);
      expect(same.body.custom).toBe(false);
      expect(await count()).toBe(0);
    });

    it('goes back to the event\u2019s scoring on reset', async () => {
      await setScoring(partner, events.mine, {
        idea: { 'I proposed it.': 10 },
      }).expect(200);
      const reset = await setScoring(partner, events.mine, null).expect(200);
      expect(reset.body).toMatchObject({ custom: false, max_score: 2 });
      const res = await sheet(partner, events.mine).expect(200);
      expect(res.body.candidates.map((c: any) => c.score)).toEqual([2, 0]);
    });

    it('rejects bad points, another event, and a volunteer', async () => {
      await setScoring(partner, events.mine, {
        idea: { 'I proposed it.': -1 },
      }).expect(400);
      await setScoring(partner, events.mine, {
        idea: { 'I proposed it.': 2.5 },
      }).expect(400);
      await setScoring(partner, events.mine, 'high').expect(400);
      await setScoring(partner, events.other, {
        idea: { 'I proposed it.': 9 },
      }).expect(403);
      await setScoring(volunteer, events.mine, null).expect(403);
    });
  });

  describe('decisions and notes', () => {
    let strongId: string;
    let otherId: string;
    const review = (token: string, id: string, body: Record<string, unknown>) =>
      http()
        .patch(`/api/admin/hiring/candidates/${id}/review`)
        .set(as(token))
        .send(body);

    beforeAll(async () => {
      strongId = (await sheet(partner, events.mine)).body.candidates[0].id;
      otherId = (await sheet(superToken, events.other)).body.candidates[0].id;
    });

    it('saves a decision, then a note without losing the decision', async () => {
      const first = await review(partner, strongId, {
        decision: 'shortlist',
      }).expect(200);
      expect(first.body).toMatchObject({ decision: 'shortlist', note: '' });

      const second = await review(partner, strongId, {
        note: '  Ask about the refund numbers.  ',
      }).expect(200);
      expect(second.body).toMatchObject({
        decision: 'shortlist',
        note: 'Ask about the refund numbers.',
      });

      const third = await review(partner, strongId, {
        decision: 'maybe',
      }).expect(200);
      expect(third.body).toMatchObject({
        decision: 'maybe',
        note: 'Ask about the refund numbers.',
      });

      const read = await sheet(partner, events.mine).expect(200);
      expect(read.body.candidates[0]).toMatchObject({
        decision: 'maybe',
        note: 'Ask about the refund numbers.',
      });
      expect(read.body.candidates[0].reviewed_at).toBeTruthy();
      expect(read.body.candidates[1].decision).toBe('none');
    });

    it('clears a note with an empty one, and a decision with none', async () => {
      const res = await review(partner, strongId, {
        decision: 'none',
        note: '',
      }).expect(200);
      expect(res.body).toMatchObject({ decision: 'none', note: '' });
      await review(partner, strongId, { decision: 'shortlist' }).expect(200);
    });

    it('keeps each reviewer’s decisions to themselves', async () => {
      await review(organizer, strongId, { decision: 'pass' }).expect(200);
      const mine = await sheet(partner, events.mine).expect(200);
      const theirs = await sheet(organizer, events.mine).expect(200);
      expect(mine.body.candidates[0].decision).toBe('shortlist');
      expect(theirs.body.candidates[0].decision).toBe('pass');
    });

    it('rejects an unknown decision, an over-long note and a missing candidate', async () => {
      await review(partner, strongId, { decision: 'hired' }).expect(400);
      await review(partner, strongId, { note: 'x'.repeat(2001) }).expect(400);
      await review(partner, '00000000-0000-4000-8000-000000000000', {
        decision: 'pass',
      }).expect(404);
    });

    it('refuses a review outside the account’s events, and from a volunteer', async () => {
      await review(partner, otherId, { decision: 'shortlist' }).expect(403);
      await review(volunteer, strongId, { decision: 'shortlist' }).expect(403);
      const [{ count }] = await db.query(
        `SELECT count(*)::int AS count FROM hiring_reviews WHERE assessment_response_id = $1`,
        [otherId],
      );
      expect(count).toBe(0);
    });
  });
});

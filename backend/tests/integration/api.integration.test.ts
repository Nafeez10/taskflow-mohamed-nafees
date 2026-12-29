import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { buildContainer } from '../../src/container.js';
import { prisma } from '../../src/infrastructure/database/prisma.client.js';
import { generateOpaqueToken, sha256Hex } from '../../src/shared/security/crypto-hasher.js';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const allowedOrigin = new URL(env.CORS_ORIGIN).origin;

describe.skipIf(!hasDatabase)('TaskFlow API Integration (PostgreSQL)', () => {
  const { app } = buildContainer();

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('returns 200 on GET /health when PostgreSQL is reachable', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/organizations');
    expect(res.status).toBe(401);
  });

  it('rejects uppercase username on POST /auth/register and enforces DB lowercase CHECK constraint', async () => {
    const res = await request(app)
      .post('/auth/register')
      .set('Origin', 'http://localhost:3000')
      .set('X-TaskFlow-Client', 'web')
      .send({
        name: 'Nafeez',
        username: 'Nafeez',
        email: 'nafeez-check@example.com',
        password: 'password123',
      });
    expect(res.status).toBe(400);
    const body = res.body as { error: string; fields: Record<string, string> };
    expect(body.error).toBe('validation failed');
    expect(body.fields.username).toContain('lowercase');

    await expect(
      prisma.user.create({
        data: {
          name: 'Direct Mixed Case',
          username: 'DirectUpper',
          email: 'direct-upper@example.com',
          passwordHash: 'hash',
        },
      }),
    ).rejects.toThrow();
  });

  it('supports anti-enumeration forgot-password and atomic single-use reset-password with session revocation', async () => {
    const anonRes = await request(app)
      .post('/auth/forgot-password')
      .set('Origin', 'http://localhost:3000')
      .set('X-TaskFlow-Client', 'web')
      .send({ email: 'missing-user-enum-check@example.com' });
    expect(anonRes.status).toBe(200);

    const unique = String(Date.now());
    const email = `reset-${unique}@example.com`;
    const username = `reset_${unique}`;

    const regRes = await request(app)
      .post('/auth/register')
      .set('Origin', 'http://localhost:3000')
      .set('X-TaskFlow-Client', 'web')
      .send({
        name: 'Reset Tester',
        username,
        email,
        password: 'oldpassword123',
      });
    expect(regRes.status).toBe(201);
    const setCookieHeader = regRes.headers['set-cookie'];
    const regCookies = Array.isArray(setCookieHeader) ? setCookieHeader : [];
    const createdBody = regRes.body as { user: { id: string } };
    const userId = createdBody.user.id;

    try {
      const rawToken = generateOpaqueToken(32);
      await prisma.passwordResetToken.create({
        data: {
          userId,
          tokenHash: sha256Hex(rawToken),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      const verifyRes = await request(app)
        .post('/auth/reset-password/verify')
        .set('Origin', 'http://localhost:3000')
        .set('X-TaskFlow-Client', 'web')
        .send({ token: rawToken });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body).toEqual({ valid: true, email });

      const resetRes = await request(app)
        .post('/auth/reset-password')
        .set('Origin', 'http://localhost:3000')
        .set('X-TaskFlow-Client', 'web')
        .send({ token: rawToken, password: 'newpassword456' });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body).toEqual({ reset: true });

      // Single-use invariant blocks replay
      const replayRes = await request(app)
        .post('/auth/reset-password')
        .set('Origin', 'http://localhost:3000')
        .set('X-TaskFlow-Client', 'web')
        .send({ token: rawToken, password: 'anotherpassword789' });
      expect(replayRes.status).toBe(400);

      // Existing refresh session is revoked
      const refreshRes = await request(app)
        .post('/auth/refresh')
        .set('Origin', allowedOrigin)
        .set('X-TaskFlow-Client', 'web')
        .set('Cookie', regCookies)
        .send({});
      expect(refreshRes.status).toBe(401);

      // New password succeeds, old password fails
      const oldLogin = await request(app)
        .post('/auth/login')
        .set('Origin', 'http://localhost:3000')
        .set('X-TaskFlow-Client', 'web')
        .send({ emailOrUsername: username, password: 'oldpassword123' });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app)
        .post('/auth/login')
        .set('Origin', allowedOrigin)
        .set('X-TaskFlow-Client', 'web')
        .send({ emailOrUsername: username, password: 'newpassword456' });
      expect(newLogin.status).toBe(200);
      const loginBody = newLogin.body as { accessToken: string; refreshToken?: string };
      expect(typeof loginBody.refreshToken).toBe('string');

      // Cookie-less refresh fallback (e.g., cross-site Incognito where cookies are blocked)
      const bodyRefresh = await request(app)
        .post('/auth/refresh')
        .set('Origin', allowedOrigin)
        .set('X-TaskFlow-Client', 'web')
        .send({ refreshToken: loginBody.refreshToken });
      expect(bodyRefresh.status).toBe(200);
      const rotatedBody = bodyRefresh.body as { accessToken: string; refreshToken?: string };
      expect(rotatedBody.refreshToken).toBeTruthy();
      expect(rotatedBody.refreshToken).not.toBe(loginBody.refreshToken);

      // Concurrent use of one token: a single winner, whose session survives the loser
      const racing = await Promise.all(
        [0, 1].map(() =>
          request(app)
            .post('/auth/refresh')
            .set('Origin', allowedOrigin)
            .set('X-TaskFlow-Client', 'web')
            .send({ refreshToken: rotatedBody.refreshToken }),
        ),
      );
      expect(racing.map((r) => r.status).sort()).toEqual([200, 409]);
      const loser = racing.find((r) => r.status === 409);
      expect(loser?.headers['set-cookie']).toBeUndefined();
      const winner = racing.find((r) => r.status === 200)?.body as { refreshToken: string };

      // Cookie-less logout revokes the family
      const bodyLogout = await request(app)
        .post('/auth/logout')
        .set('Origin', allowedOrigin)
        .set('X-TaskFlow-Client', 'web')
        .send({ refreshToken: winner.refreshToken });
      expect(bodyLogout.status).toBe(204);

      const postLogoutRefresh = await request(app)
        .post('/auth/refresh')
        .set('Origin', allowedOrigin)
        .set('X-TaskFlow-Client', 'web')
        .send({ refreshToken: winner.refreshToken });
      expect(postLogoutRefresh.status).toBe(401);
    } finally {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  });
});


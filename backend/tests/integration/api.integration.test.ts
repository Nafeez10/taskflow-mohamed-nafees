import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { buildContainer } from '../../src/container.js';
import { prisma } from '../../src/infrastructure/database/prisma.client.js';

const hasDatabase = Boolean(process.env.DATABASE_URL);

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
});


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
});


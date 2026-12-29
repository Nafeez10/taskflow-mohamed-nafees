import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../../src/config/env.js';
import { buildContainer } from '../../src/container.js';
import { prisma } from '../../src/infrastructure/database/prisma.client.js';
import { JwtTokenService } from '../../src/infrastructure/security/jwt-token.service.js';
import { generateOpaqueToken, sha256Hex } from '../../src/shared/security/crypto-hasher.js';

// Loading env.ts also loads .env, so never let this suite reach a remote (possibly live) database.
const isLocalDatabase = ['localhost', '127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname);
const ROUNDS = 15;

interface TestUser {
  id: string;
  email: string;
  bearer: string;
}

describe.skipIf(!isLocalDatabase)('Concurrent requests (PostgreSQL)', () => {
  const { app } = buildContainer();
  const tokens = new JwtTokenService(env.JWT_ACCESS_SECRET, '15m');
  const userIds: string[] = [];
  let server: Server;
  let owner: TestUser;
  let projectId: string;

  async function createUser(): Promise<TestUser> {
    const name = `race_${randomUUID().slice(0, 8)}`;
    const user = await prisma.user.create({
      data: {
        name,
        username: name,
        email: `${name}@example.com`,
        passwordHash: 'unused',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    const jwt = tokens.signAccessToken({ sub: user.id, email: user.email });
    return { id: user.id, email: user.email, bearer: `Bearer ${jwt}` };
  }

  beforeAll(async () => {
    server = app.listen(0);
    owner = await createUser();
    const org = await request(server)
      .post('/organizations')
      .set('Authorization', owner.bearer)
      .send({ name: `Race Org ${randomUUID()}` });
    expect(org.status).toBe(201);
    const orgId = (org.body as { id: string }).id;
    const project = await request(server)
      .post(`/organizations/${orgId}/projects`)
      .set('Authorization', owner.bearer)
      .send({ name: 'Race Project' });
    projectId = (project.body as { id: string }).id;
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { ownerId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    server.close();
    await prisma.$disconnect();
  });

  it('keeps the winning session alive however late the losing refresh arrives', async () => {
    const user = await createUser();
    const refresh = (refreshToken: string): request.Test =>
      request(server)
        .post('/auth/refresh')
        .set('X-TaskFlow-Client', 'web')
        .send({ refreshToken });

    for (const delayMs of [0, 2, 5, 10, 20, 50]) {
      const raw = generateOpaqueToken(48);
      await prisma.refreshTokenFamily.create({
        data: {
          userId: user.id,
          tokens: {
            create: { tokenHash: sha256Hex(raw), expiresAt: new Date(Date.now() + 60_000) },
          },
        },
      });
      const results = await Promise.all([
        refresh(raw).then((r) => r),
        new Promise((resolve) => setTimeout(resolve, delayMs)).then(() => refresh(raw)),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const winner = results.find((r) => r.status === 200)?.body as { refreshToken: string };
      expect((await refresh(winner.refreshToken)).status).toBe(200);
    }
  });

  it('never loses a task that was created while its column was being deleted', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const column = await request(server)
        .post(`/projects/${projectId}/columns`)
        .set('Authorization', owner.bearer)
        .send({ name: 'Doomed' });
      const slug = (column.body as { id: string }).id;
      const create = (): Promise<request.Response> =>
        request(server)
          .post(`/projects/${projectId}/tasks`)
          .set('Authorization', owner.bearer)
          .send({ title: 'T', column_id: slug })
          .then((r) => r);

      const [removed, ...created] = await Promise.all([
        request(server)
          .delete(`/projects/${projectId}/columns/${slug}`)
          .set('Authorization', owner.bearer),
        ...Array.from({ length: 8 }, create),
      ]);

      expect(removed.status).toBe(204);
      expect(created.every((r) => r.status === 201 || r.status === 400)).toBe(true);
      const ids = created
        .filter((r) => r.status === 201)
        .map((r) => (r.body as { id: string }).id);
      expect(await prisma.task.count({ where: { id: { in: ids } } })).toBe(ids.length);
    }
  });

  it.each(['revoke', 'decline'] as const)(
    'gives accept and %s a single consistent outcome',
    async (action) => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const invitee = await createUser();
        const invitation = await prisma.projectInvitation.create({
          data: {
            projectId,
            invitedById: owner.id,
            inviteeEmail: invitee.email,
            tokenHash: sha256Hex(generateOpaqueToken(32)),
            expiresAt: new Date(Date.now() + 60_000),
          },
        });
        const close =
          action === 'revoke'
            ? request(server)
                .delete(`/projects/${projectId}/invitations/${invitation.id}`)
                .set('Authorization', owner.bearer)
            : request(server)
                .post(`/invitations/${invitation.id}/decline`)
                .set('Authorization', invitee.bearer);

        const [accepted, closed] = await Promise.all([
          request(server)
            .post(`/invitations/${invitation.id}/accept`)
            .set('Authorization', invitee.bearer),
          close,
        ]);

        expect(closed.status).toBe(204);
        const { status } = await prisma.projectInvitation.findUniqueOrThrow({
          where: { id: invitation.id },
        });
        const membership = await prisma.projectContributor.count({
          where: { projectId, userId: invitee.id },
        });
        if (accepted.status === 200) {
          expect([status, membership]).toEqual(['ACCEPTED', 1]);
        } else {
          expect((accepted.body as { error: string }).error).toBe('invite_revoked');
          expect([status, membership]).toEqual(['REVOKED', 0]);
        }
      }
    },
  );

  it('answers simultaneous forgot-password requests identically and issues one link', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const user = await createUser();
      const responses = await Promise.all(
        [0, 1, 2].map(() =>
          request(server).post('/auth/forgot-password').send({ email: user.email }),
        ),
      );
      expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(1);
    }
  });
});

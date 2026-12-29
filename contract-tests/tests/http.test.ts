import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { expectError, expectInvalid, expectOk, ORGANIZATION, shape, str } from '../src/assert.js';
import { CORS_ORIGIN, SERVICE_LOG } from '../src/env.js';
import { call, get, patch, post, type Reply } from '../src/http.js';
import { one, q } from '../src/db.js';
import { org, project, session, uid, user } from '../src/seed.js';

describe('GET /health', () => {
  it('reports the database', async () => {
    const body = expectOk(await get('/health'), 200, shape({ status: str, database: str }));
    expect(body).toEqual({ status: 'ok', database: 'connected' });
  });
  it('ignores credentials', async () => {
    expect((await get('/health', { token: 'garbage' })).status).toBe(200);
  });
  it('answers HEAD without a body', async () => {
    const res = await call('HEAD', '/health');
    expect([res.status, res.text]).toEqual([200, '']);
  });
});

describe('CORS', () => {
  const expectCors = (res: Reply): void => {
    expect(res.headers.get('access-control-allow-origin')).toBe(CORS_ORIGIN);
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    expect(res.headers.get('vary')?.toLowerCase()).toContain('origin');
  };

  it('puts the configured origin on every kind of response', async () => {
    const u = await user();
    const o = await org(u);
    const s = await session(u.id);
    const replies: [number, Reply][] = [
      [200, await get('/health')],
      [401, await get('/organizations')],
      [404, await get('/no/such/route', { token: u.token })],
      [400, await post('/organizations', { token: u.token, body: {} })],
      [201, await post('/organizations', { token: u.token, body: { name: 'Cors' } })],
      [403, await post('/auth/refresh', { cookie: s.raw })],
      [204, await post('/auth/logout', { cookie: s.raw, web: true })],
      [204, await call('DELETE', `/organizations/${o.id}`, { token: u.token })],
    ];
    for (const [status, res] of replies) {
      expect(res.status, res.text).toBe(status);
      expectCors(res);
    }
  });

  it('processes requests from foreign origins instead of rejecting them', async () => {
    const u = await user();
    for (const origin of ['https://evil.example', 'null', CORS_ORIGIN]) {
      const res = await post('/organizations', { token: u.token, body: { name: 'Foreign' }, headers: { Origin: origin } });
      expectOk(res, 201, ORGANIZATION);
      expectCors(res);
    }
  });

  it.each([
    ['a known path', '/organizations'],
    ['a guarded path with a bad ID', '/projects/nope/tasks'],
    ['an unknown path', '/no/such/route'],
    ['the root', '/'],
    ['a rate-limited path', '/auth/login'],
  ])('answers OPTIONS with 204 on %s', async (_, path) => {
    const requests: Record<string, string>[] = [
      {},
      { Origin: CORS_ORIGIN, 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'authorization' },
      { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'TRACE', 'Access-Control-Request-Headers': 'x-evil' },
    ];
    for (const headers of requests) {
      const res = await call('OPTIONS', path, { headers });
      expect([res.status, res.text]).toEqual([204, '']);
      expectCors(res);
      const items = (name: string): string[] =>
        (res.headers.get(name) ?? '').split(',').map((v) => v.trim().toLowerCase()).sort();
      expect(items('access-control-allow-methods')).toEqual(['delete', 'get', 'options', 'patch', 'post', 'put']);
      expect(items('access-control-allow-headers')).toEqual(['authorization', 'content-type', 'x-taskflow-client']);
      expect(res.headers.has('ratelimit')).toBe(false);
    }
  });
});

describe('response headers', () => {
  it('include the basic protections and no server fingerprint', async () => {
    const u = await user();
    for (const res of [await get('/health'), await get('/auth/me'), await get('/organizations', { token: u.token })]) {
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toMatch(/^(SAMEORIGIN|DENY)$/i);
      expect(res.headers.has('x-powered-by')).toBe(false);
    }
  });

  it('allow no shared caching of private data', async () => {
    const u = await user();
    const res = await get('/organizations', { token: u.token });
    // Accepted difference: Node sends a weak ETag and no Cache-Control, Java sends no-store.
    const weakEtag = res.headers.get('etag')?.startsWith('W/') ?? false;
    const noStore = res.headers.get('cache-control')?.includes('no-store') ?? false;
    expect(weakEtag || noStore).toBe(true);
    expect(res.headers.get('cache-control') ?? '').not.toContain('public');
  });
});

describe('unknown routes', () => {
  // Includes known paths with the wrong method, which are 404 rather than 405.
  it.each([
    ['GET', '/no/such/route'], ['GET', '/'], ['GET', '/auth/login'], ['GET', '/auth/unknown'], ['POST', '/health'],
    ['PUT', '/organizations'], ['PUT', '/organizations/7d9f1c52-0000-4000-8000-000000000000'],
    ['GET', '/projects'], ['POST', '/projects'], ['GET', '/tasks'], ['POST', '/tasks/mine'],
    ['GET', '/tasks/7d9f1c52-0000-4000-8000-000000000000'], ['DELETE', '/auth/me'], ['POST', '/invitations/mine'],
    ['GET', '/invitations/7d9f1c52-0000-4000-8000-000000000000'], ['GET', '/organizations/x/unknown'],
    ['DELETE', '/projects/x/members/y'], ['PATCH', '/projects/x/contributors/y'],
  ])('%s %s: 401 anonymous, 403 unverified, 404 verified', async (method, path) => {
    const [ok, unverified] = await Promise.all([user(), user({ verified: false })]);
    expectError(await call(method, path), 401, 'unauthorized', { message: 'Missing bearer token' });
    expectError(await call(method, path, { token: 'bad' }), 401, 'unauthorized');
    expectError(await call(method, path, { token: unverified.token }), 403, 'email_not_verified');
    expectError(await call(method, path, { token: ok.token }), 404, 'not found', { message: 'Route not found' });
  });

  it('path case and trailing slashes', async () => {
    const u = await user();
    for (const path of ['/Organizations', '/organizations/']) {
      // Accepted difference: Express matches loosely (200), Java matches exactly (404).
      expect([200, 404]).toContain((await get(path, { token: u.token })).status);
    }
  });
});

describe('request bodies', () => {
  const create = async (o: object): Promise<Reply> => post('/organizations', { token: (await user()).token, ...o });

  it('a missing body, or one that is not declared as JSON, is a validation error at the root', async () => {
    expectInvalid(await create({}), 'root');
    expectInvalid(await create({ raw: '{"name":"x"}' }), 'root');
    expectInvalid(await create({ raw: '{"name":"x"}', contentType: 'text/plain' }), 'root');
    expectInvalid(await create({ raw: 'name=x', contentType: 'application/x-www-form-urlencoded' }), 'root');
    expectInvalid(await create({ raw: '<name>x</name>', contentType: 'application/xml' }), 'root');
  });

  it('the same holds for public and PATCH routes', async () => {
    const u = await user();
    const o = await org(u);
    for (const path of ['/auth/register', '/auth/login', '/auth/verify-email', '/auth/forgot-password',
      '/auth/reset-password/verify', '/auth/reset-password']) {
      expectInvalid(await post(path), 'root');
      expectInvalid(await post(path, { raw: '{}', contentType: 'text/plain' }), 'root');
    }
    expectInvalid(await patch(`/organizations/${o.id}`, { token: u.token }), 'root');
  });

  it('an empty body declared as JSON is a validation error', async () => {
    // Accepted difference: Node treats it as {}, Java as missing.
    const expectEmpty = (res: Reply, ...fields: string[]): void =>
      expectInvalid(res, ...(res.body?.fields?.root === undefined ? fields : ['root']));
    const empty = { raw: '', contentType: 'application/json' };
    expectEmpty(await create(empty), 'name');
    expectEmpty(await post('/auth/login', empty), 'emailOrUsername', 'password');
  });

  it('an array is a validation error at the root', async () => {
    expectInvalid(await create({ body: [] }), 'root');
    expectInvalid(await create({ body: [{ name: 'x' }] }), 'root');
  });

  it('accepts a charset parameter and ignores unknown properties', async () => {
    const res = await create({ raw: '{"name":"Zoë 😀","owner_id":"x","extra":{"a":[1]}}', contentType: 'application/json; charset=utf-8' });
    expect(expectOk(res, 201, ORGANIZATION).name).toBe('Zoë 😀');
  });

  it('answers in JSON whatever the client accepts', async () => {
    const res = await create({ body: { name: 'x' }, headers: { Accept: 'text/html' } });
    expectOk(res, 201, ORGANIZATION);
  });

  it('malformed JSON', async () => {
    for (const raw of ['{"name":', '{name:"x"}', 'null', '"x"']) {
      const res = await create({ raw, contentType: 'application/json' });
      expectInvalid(res, 'root');
    }
  });

  it('size: well under 1 MB is parsed, well over it is not', async () => {
    expectInvalid(await create({ body: { name: 'x', description: 'd'.repeat(900_000) } }), 'description');
    // Accepted difference: Node answers 500, Java 413.
    expect([413, 500]).toContain((await create({ body: { name: 'd'.repeat(1_500_000) } })).status);
  });
});

describe('timestamps', () => {
  it('have exactly three decimals, whatever is stored', async () => {
    const u = await user();
    const o = await org(u);
    const p = await project(o.id, u);
    for (const [stored, shown] of [
      ['2026-01-02T03:04:05Z', '2026-01-02T03:04:05.000Z'],
      ['2026-01-02T03:04:05.1Z', '2026-01-02T03:04:05.100Z'],
      ['2026-01-02T03:04:05.120Z', '2026-01-02T03:04:05.120Z'],
      ['2026-01-02T03:04:05.123456Z', '2026-01-02T03:04:05.123Z'],
      ['2026-01-02T03:04:05.123999Z', '2026-01-02T03:04:05.123Z'],
      ['2026-06-30T23:59:59.001+05:30', '2026-06-30T18:29:59.001Z'],
    ]) {
      await q('UPDATE organizations SET created_at = $2, updated_at = $2 WHERE id = $1', [o.id, stored]);
      await q('UPDATE projects SET created_at = $2, updated_at = $2 WHERE id = $1', [p.id, stored]);
      const a = (await get(`/organizations/${o.id}`, { token: u.token })).body;
      const b = (await get(`/projects/${p.id}`, { token: u.token })).body;
      expect([a.created_at, a.updated_at, b.created_at, b.updated_at]).toEqual([shown, shown, shown, shown]);
    }
  });

  it('written by the service read back identically', async () => {
    const u = await user();
    const created = expectOk(await post('/organizations', { token: u.token, body: { name: 'Clock' } }), 201);
    expect((await get(`/organizations/${created.id}`, { token: u.token })).body).toEqual(created);
    const age = await one('SELECT extract(epoch FROM now() - updated_at)::float AS s FROM organizations WHERE id = $1', [created.id]);
    expect(Math.abs(age.s)).toBeLessThan(5);
  });
});

describe('service log', () => {
  it.skipIf(!SERVICE_LOG)('never contains tokens, cookies or passwords from requests', async () => {
    const canary = `canary${uid()}${uid()}`;
    const headers = { Referer: `https://app.taskflow.test/invites/accept?token=${canary}` };
    await get(`/invitations/verify?token=${canary}`, { headers });
    await post('/auth/verify-email', { body: { token: canary }, headers });
    await post('/auth/refresh', { cookie: canary, web: true, headers });
    await post('/auth/login', { body: { emailOrUsername: 'nobody', password: canary }, headers });
    await post('/auth/login', { raw: `{"password":"${canary}",`, contentType: 'application/json', headers });
    await get('/auth/me', { token: canary, headers });
    await get(`/no/such/route?token=${canary}`, { headers });
    await new Promise((r) => setTimeout(r, 2000));
    const log = await readFile(SERVICE_LOG ?? '', 'utf8');
    expect(log.length).toBeGreaterThan(0);
    expect(log.split('\n').filter((line) => line.includes(canary))).toEqual([]);
  });
});

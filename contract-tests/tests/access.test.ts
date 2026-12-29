import { describe, expect, it } from 'vitest';
import { expectError, expectInvalid, expectInvalidSome } from '../src/assert.js';
import { ENDPOINTS, fill, paramKey, PLACEHOLDER, type Endpoint } from '../src/endpoints.js';
import { call, get } from '../src/http.js';
import { accessToken, signJwt } from '../src/jwt.js';
import { NOBODY, user } from '../src/seed.js';
import { q, serverNow } from '../src/db.js';

const label = (e: Endpoint): string => `${e.method} ${e.path}`;
const table = (list: Endpoint[]): [string, Endpoint][] => list.map((e) => [label(e), e]);
const guarded = ENDPOINTS.filter((e) => e.auth !== 'public');
const verifiedOnly = ENDPOINTS.filter((e) => e.auth === 'verified');

it('the endpoint table lists all 45 endpoints', () => {
  expect(new Set(ENDPOINTS.map(label)).size).toBe(45);
});

describe('401 before anything else', () => {
  // Malformed IDs and no body: authentication must be decided before validation.
  it.each(table(guarded))('%s without a token', async (_, e) => {
    const res = await call(e.method, fill(e.path, 'not-a-uuid'));
    expectError(res, 401, 'unauthorized', { message: 'Missing bearer token' });
  });

  it.each(table(guarded))('%s with an invalid token', async (_, e) => {
    const res = await call(e.method, fill(e.path, 'not-a-uuid'), { token: 'not.a.jwt' });
    expectError(res, 401, 'unauthorized', { message: 'Invalid or expired access token' });
  });
});

describe('unverified accounts', () => {
  it.each(table(verifiedOnly))('403 before validation: %s', async (_, e) => {
    const u = await user({ verified: false });
    const res = await call(e.method, fill(e.path, 'not-a-uuid'), { token: u.token });
    expectError(res, 403, 'email_not_verified', {
      message: 'Please verify your email address before accessing workspaces.',
    });
  });

  it('gain access with the same token once the email is verified', async () => {
    const u = await user({ verified: false });
    await q('UPDATE users SET email_verified_at = now() WHERE id = $1', [u.id]);
    expect((await get('/organizations', { token: u.token })).status).toBe(200);
  });
});

describe('unknown resources', () => {
  it.each(table(ENDPOINTS.filter((e) => e.notFound)))('404: %s', async (_, e) => {
    const u = await user();
    const res = await call(e.method, fill(e.path), { token: u.token, ...(e.body ? { body: e.body } : {}) });
    expectError(res, 404, 'not found', { message: e.notFound ?? '' });
  });
});

describe('malformed IDs', () => {
  const cases = ENDPOINTS.flatMap((e) =>
    (e.path.match(PLACEHOLDER) ?? [])
      .filter((p) => p !== ':column')
      .map((p) => [`${label(e)} with a bad ${p}`, e, p] as const),
  );
  it.each(cases)('400: %s', async (_, e, bad) => {
    const u = await user();
    const path = fill(e.path.replace(bad, '1-1-1-1-1'));
    const res = await call(e.method, path, { token: u.token, ...(e.body ? { body: e.body } : {}) });
    expectInvalid(res, paramKey(bad, e.path));
  });

  it('reports malformed IDs, but not the body', async () => {
    const u = await user();
    const res = await call('PATCH', '/organizations/x/members/y/permissions', { token: u.token, body: {} });
    expectInvalidSome(res, 'orgId', 'userId');
  });

  it.each([
    'x', '1-1-1-1-1', NOBODY.replaceAll('-', ''), `{${NOBODY}}`, `${NOBODY}0`, NOBODY.replace('7', 'g'), `urn:uuid:${NOBODY}`,
  ])('rejects %s', async (bad) => {
    const u = await user();
    expectInvalid(await get(`/organizations/${encodeURIComponent(bad)}`, { token: u.token }), 'orgId');
  });

  it.each(['00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff', NOBODY.toUpperCase()])(
    'accepts %s as well-formed', async (good) => {
      const u = await user();
      expectError(await get(`/organizations/${good}`, { token: u.token }), 404, 'not found');
    },
  );
});

describe('access tokens', () => {
  const me = (token: string): ReturnType<typeof get> => get('/auth/me', { token });
  const rejected = { message: 'Invalid or expired access token' };

  it('expire without any clock skew', async () => {
    const u = await user();
    expect((await me(await accessToken(u, 20))).status).toBe(200);
    for (const ttl of [-1, -5, -59]) {
      expectError(await me(await accessToken(u, ttl)), 401, 'unauthorized', rejected);
    }
  });

  it('need the right signature, algorithm and claims', async () => {
    const u = await user();
    const exp = Math.floor((await serverNow()) / 1000) + 600;
    const claims = { sub: u.id, email: u.email, exp };
    expect((await me(signJwt(claims))).status).toBe(200);
    const bad = [
      signJwt(claims, 'some-other-secret-of-sufficient-length'),
      signJwt(claims, undefined, { alg: 'none', typ: 'JWT' }),
      `${signJwt(claims, undefined, { alg: 'none', typ: 'JWT' }).split('.').slice(0, 2).join('.')}.`,
      signJwt({ email: u.email, exp }),
      signJwt({ sub: u.id, exp }),
      `${signJwt(claims)}x`,
    ];
    for (const token of bad) expectError(await me(token), 401, 'unauthorized', rejected);
  });

  it('of a user who no longer exists are refused', async () => {
    const token = await accessToken({ id: NOBODY, email: 'gone@contract.test' });
    expectError(await me(token), 401, 'unauthorized', { message: 'Account not found' });
  });

  it('are only read from a "Bearer " header', async () => {
    const u = await user();
    for (const value of [`bearer ${u.token}`, `Basic ${u.token}`, u.token, 'Bearer']) {
      const res = await get('/auth/me', { headers: { Authorization: value } });
      expectError(res, 401, 'unauthorized', { message: 'Missing bearer token' });
    }
  });

  it('identify the user by ID; profile data comes from the database', async () => {
    const u = await user();
    const res = await me(await accessToken({ id: u.id, email: 'stale@contract.test' }));
    expect(res.body.email).toBe(u.email);
  });
});

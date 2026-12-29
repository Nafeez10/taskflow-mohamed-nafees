import { describe, expect, it } from 'vitest';
import { expectCookieUntouched, expectError, expectOk } from '../src/assert.js';
import { get, post, uniqueIp, type CallOptions, type Reply } from '../src/http.js';
import { session, user } from '../src/seed.js';

const AUTH = 'Too many authentication attempts. Please try again shortly.';
const INVITE = 'Too many invitation requests. Please try again shortly.';

/** draft-7: `RateLimit: limit=30, remaining=29, reset=900` and `RateLimit-Policy: 30;w=900`. */
function limits(res: Reply): { limit: number; remaining: number; reset: number } {
  const header = res.headers.get('ratelimit') ?? '';
  const part = (name: string): number => Number(new RegExp(`${name}=(\\d+)`).exec(header)?.[1]);
  return { limit: part('limit'), remaining: part('remaining'), reset: part('reset') };
}
function expectLimits(res: Reply, limit: number, remaining: number): void {
  const seen = limits(res);
  expect(seen).toMatchObject({ limit, remaining });
  expect(seen.reset).toBeGreaterThan(800);
  expect(seen.reset).toBeLessThanOrEqual(900);
  expect(res.headers.get('ratelimit-policy')).toBe(`${limit};w=900`);
}
function expectLimited(res: Reply, message: string): void {
  expectError(res, 429, 'rate_limited', { message });
  const retry = Number(res.headers.get('retry-after'));
  expect(retry).toBeGreaterThan(800);
  expect(retry).toBeLessThanOrEqual(900);
  expect(res.headers.get('access-control-allow-origin')).not.toBeNull();
}
const use = async (n: number, one: () => Promise<Reply>): Promise<Reply[]> => Promise.all(Array.from({ length: n }, one));
const cheapAuth = (ip: string): Promise<Reply> => post('/auth/verify-email', { ip, body: {} });
const cheapInvite = (ip: string): Promise<Reply> => get('/invitations/verify', { ip });

describe('the authentication limit', () => {
  it('is shared by every limited route, at 30 per address', async () => {
    const ip = uniqueIp();
    const u = await user();
    const requests: [string, CallOptions][] = [
      ['/auth/register', { body: {} }],
      ['/auth/login', { body: {} }],
      ['/auth/refresh', {}], // rejected by the cross-site check, but counted before it
      ['/auth/verify-email', { body: {} }],
      ['/auth/resend-verification', { token: u.token }],
      ['/auth/forgot-password', { body: {} }],
      ['/auth/reset-password/verify', { body: {} }],
      ['/auth/reset-password', { body: {} }],
    ];
    let remaining = 30;
    for (const [path, o] of requests) expectLimits(await post(path, { ...o, ip }), 30, --remaining);
    expect(new Set((await use(remaining, () => cheapAuth(ip))).map((r) => r.status))).toEqual(new Set([400]));

    for (const [path, o] of requests) expectLimited(await post(path, { ...o, ip }), AUTH);
    expectLimits(await post('/auth/login', { ip, body: {} }), 30, 0);
  });

  it('is exact under concurrency', async () => {
    const ip = uniqueIp();
    const replies = await use(45, () => cheapAuth(ip));
    expect(replies.filter((r) => r.status === 400)).toHaveLength(30);
    expect(replies.filter((r) => r.status === 429)).toHaveLength(15);
  });

  it('leaves the session alone when it rejects a refresh', async () => {
    const ip = uniqueIp();
    const s = await session((await user()).id);
    await use(30, () => cheapAuth(ip));
    const res = await post('/auth/refresh', { ip, cookie: s.raw, web: true });
    expectLimited(res, AUTH);
    expectCookieUntouched(res);
    expect((await post('/auth/refresh', { cookie: s.raw, web: true })).status).toBe(200);
  });

  it('does not count a resend without a valid token, because authentication comes first', async () => {
    const ip = uniqueIp();
    for (const res of await use(35, () => post('/auth/resend-verification', { ip }))) {
      expectError(res, 401, 'unauthorized');
      expect(res.headers.has('ratelimit')).toBe(false);
    }
    expectLimits(await cheapAuth(ip), 30, 29);
  });

  it('does not cover me, verification-status, logout or other modules', async () => {
    const ip = uniqueIp();
    const u = await user({ verified: false });
    await use(30, () => cheapAuth(ip));
    for (const res of [
      await get('/auth/me', { ip, token: u.token }),
      await get('/auth/verification-status', { ip, token: u.token }),
      await post('/auth/logout', { ip, web: true }),
      await get('/health', { ip }),
    ]) {
      expect(res.status).toBeLessThan(300);
      expect(res.headers.has('ratelimit')).toBe(false);
    }
  });
});

describe('the invitation limit', () => {
  it('is separate, and shared by verify and accept at 40 per address', async () => {
    const ip = uniqueIp();
    const u = await user();
    const accept = (): Promise<Reply> => post('/invitations/accept', { ip, token: u.token, body: {} });
    await use(30, () => cheapAuth(ip));
    expectLimits(await cheapInvite(ip), 40, 39);
    expectLimits(await accept(), 40, 38);
    await use(38, () => cheapInvite(ip));
    expectLimited(await cheapInvite(ip), INVITE);
    expectLimited(await accept(), INVITE);
  });

  it('does not count accepts that fail authentication or lack a verified email', async () => {
    const ip = uniqueIp();
    const u = await user({ verified: false });
    expectError(await post('/invitations/accept', { ip, body: {} }), 401, 'unauthorized');
    expectError(await post('/invitations/accept', { ip, token: u.token, body: {} }), 403, 'email_not_verified');
    expectLimits(await cheapInvite(ip), 40, 39);
  });

  it('does not cover accepting or declining by ID, nor listing', async () => {
    const ip = uniqueIp();
    const u = await user();
    await use(40, () => cheapInvite(ip));
    const id = '7d9f1c52-0000-4000-8000-000000000000';
    for (const res of await use(45, () => post(`/invitations/${id}/accept`, { ip, token: u.token }))) {
      expect(res.status).toBe(404);
      expect(res.headers.has('ratelimit')).toBe(false);
    }
    expectError(await post(`/invitations/${id}/decline`, { ip, token: u.token }), 404, 'not found');
    expectOk(await get('/invitations/mine', { ip, token: u.token }), 200);
  });
});

describe('the client address', () => {
  it('is the last X-Forwarded-For entry, so earlier entries cannot be used to escape', async () => {
    const [real, victim] = [uniqueIp(), uniqueIp()];
    await use(30, () => cheapAuth(`${uniqueIp()}, ${real}`));
    expectLimited(await cheapAuth(`${uniqueIp()}, ${real}`), AUTH);
    expectLimited(await cheapAuth(`${uniqueIp()}, ${uniqueIp()}, ${real}`), AUTH);
    expectLimited(await cheapAuth(real), AUTH);
    // Nor to use up somebody else's allowance.
    expectLimits(await cheapAuth(`${victim}, ${uniqueIp()}`), 30, 29);
    expectLimits(await cheapAuth(victim), 30, 29);
  });

  it('is not taken from other forwarding headers', async () => {
    const ip = uniqueIp();
    const fake = uniqueIp();
    const headers = { 'X-Real-IP': fake, Forwarded: `for=${fake}`, 'X-Client-IP': fake, 'CF-Connecting-IP': fake };
    expectLimits(await post('/auth/verify-email', { ip, body: {}, headers }), 30, 29);
    expectLimits(await cheapAuth(ip), 30, 28);
    expectLimits(await cheapAuth(fake), 30, 29);
  });
});

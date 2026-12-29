import { describe, expect, it } from 'vitest';
import {
  expectCookieCleared, expectCookieSet, expectCookieUntouched, expectError, expectOk, SESSION,
} from '../src/assert.js';
import { count, holdRows, one, q } from '../src/db.js';
import { CORS_ORIGIN } from '../src/env.js';
import { post, get, uniqueIp, type CallOptions, type Reply } from '../src/http.js';
import { familyRevoked, row, session, sha256, user, type Session, type User } from '../src/seed.js';

const refresh = (raw?: string, o: CallOptions = {}): Promise<Reply> =>
  post('/auth/refresh', { web: true, ...(raw === undefined ? {} : { cookie: raw }), ...o });
const logout = (raw?: string, o: CallOptions = {}): Promise<Reply> =>
  post('/auth/logout', { web: true, ...(raw === undefined ? {} : { cookie: raw }), ...o });

const setup = async (o?: Parameters<typeof session>[1]): Promise<{ u: User; s: Session }> => {
  const u = await user();
  return { u, s: await session(u.id, o) };
};
/** Pretends the rotation happened `seconds` ago. */
const ageRotation = (s: Session, seconds: number): Promise<unknown> =>
  q('UPDATE refresh_tokens SET revoked_at = now() - make_interval(secs => $2) WHERE id = $1', [s.tokenId, seconds]);

function expectReplay(res: Reply): void {
  expectError(res, 409, 'conflict', { message: 'Session was already refreshed by another request' });
  expectCookieUntouched(res);
}
function expectSignedOut(res: Reply, message: string): void {
  expectError(res, 401, 'unauthorized', { message });
  expectCookieCleared(res);
}
const REUSE = 'Refresh token reuse detected';

describe('POST /auth/refresh', () => {
  it('rotates the token within its family', async () => {
    const { u, s } = await setup();
    const res = await refresh(s.raw);
    const body = expectOk(res, 200, SESSION);
    expect(body.user).toMatchObject({ id: u.id, email: u.email, email_verified: true });
    expect(body.refreshToken).not.toBe(s.raw);
    expectCookieSet(res, body.refreshToken);
    expect((await get('/auth/me', { token: body.accessToken })).status).toBe(200);

    const next = await one(
      `SELECT id, family_id, revoked_at, replaced_by_id, extract(epoch FROM expires_at - now())::float AS ttl
       FROM refresh_tokens WHERE token_hash = $1`, [sha256(body.refreshToken)]);
    expect(next).toMatchObject({ family_id: s.familyId, revoked_at: null, replaced_by_id: null });
    expect(Math.abs(next.ttl - 7 * 86_400)).toBeLessThan(60);
    const old = await row('refresh_tokens', s.tokenId);
    expect(old.revoked_at).toBeInstanceOf(Date);
    expect(old.replaced_by_id).toBe(next.id);
    expect(await familyRevoked(s.familyId)).toBe(false);

    expect((await refresh(body.refreshToken)).status).toBe(200);
  });

  it('works for unverified accounts', async () => {
    const u = await user({ verified: false });
    expect((await refresh((await session(u.id)).raw)).body.user.email_verified).toBe(false);
  });

  describe('where the token comes from', () => {
    it('the body works when there is no cookie, or an empty one', async () => {
      const [a, b] = [await setup(), await setup()];
      expect((await refresh(undefined, { body: { refreshToken: `  ${a.s.raw} ` } })).status).toBe(200);
      expect((await refresh('', { body: { refreshToken: b.s.raw } })).status).toBe(200);
    });

    it('the cookie wins over the body, even when it is the bad one', async () => {
      const [a, b] = [await setup(), await setup()];
      const res = await refresh(a.s.raw, { body: { refreshToken: b.s.raw } });
      expect(expectOk(res, 200).user.id).toBe(a.u.id);
      expect((await row('refresh_tokens', b.s.tokenId)).revoked_at).toBeNull();
      expectSignedOut(await refresh('stale', { body: { refreshToken: b.s.raw } }), 'Invalid refresh token');
    });

    it('other cookies do not matter', async () => {
      const { s } = await setup();
      const headers = { Cookie: `theme=dark; taskflow_refresh_token=${s.raw}; x="y z"` };
      expect((await refresh(undefined, { headers })).status).toBe(200);
    });

    it.each<[string, CallOptions]>([
      ['nothing', {}],
      ['an empty object', { body: {} }],
      ['a number', { body: { refreshToken: 12345 } }],
      ['null', { body: { refreshToken: null } }],
      ['an array', { body: { refreshToken: ['x'] } }],
      ['an object', { body: { refreshToken: { a: 1 } } }],
      ['blanks', { body: { refreshToken: '   ' } }],
      ['an array body', { body: [] }],
      ['an empty JSON body', { raw: '', contentType: 'application/json' }],
      ['a plain-text body', { raw: 'refreshToken=x', contentType: 'text/plain' }],
    ])('%s counts as no token', async (_, o) => {
      expectSignedOut(await refresh(undefined, o), 'Refresh token missing');
      const out = await logout(undefined, o);
      expectOk(out, 204);
      expectCookieCleared(out);
    });
  });

  it('rejects an unknown token', async () => {
    expectSignedOut(await refresh('unknown'), 'Invalid refresh token');
  });

  it('an expired token ends the session', async () => {
    const { s } = await setup({ expiresIn: -1 });
    expectSignedOut(await refresh(s.raw), 'Refresh token expired');
    expect(await familyRevoked(s.familyId)).toBe(true);
    expectSignedOut(await refresh(s.raw), REUSE);
  });

  describe('replaying a rotated token', () => {
    it('within 10 seconds is a conflict that harms nobody', async () => {
      const { s } = await setup();
      const winner = (await refresh(s.raw)).body.refreshToken as string;
      expectReplay(await refresh(s.raw));
      await ageRotation(s, 8);
      expectReplay(await refresh(s.raw));
      expect(await familyRevoked(s.familyId)).toBe(false);
      expect((await refresh(winner)).status).toBe(200);
    });

    it('after 10 seconds is theft: the whole family is revoked, and stays revoked', async () => {
      const { s } = await setup();
      const winner = (await refresh(s.raw)).body.refreshToken as string;
      await ageRotation(s, 10.5);
      expectSignedOut(await refresh(s.raw), REUSE);
      // The revocation must be committed although the request failed.
      expect(await familyRevoked(s.familyId)).toBe(true);
      expectSignedOut(await refresh(winner), REUSE);
    });

    it('within 10 seconds of rotation but in a revoked family is theft', async () => {
      const { s } = await setup();
      expect((await refresh(s.raw)).status).toBe(200);
      await q('UPDATE refresh_token_families SET revoked_at = now() WHERE id = $1', [s.familyId]);
      expectSignedOut(await refresh(s.raw), REUSE);
    });

    it('a token revoked without a successor gets no grace', async () => {
      const { s } = await setup();
      await ageRotation(s, 1);
      expectSignedOut(await refresh(s.raw), REUSE);
      expect(await familyRevoked(s.familyId)).toBe(true);
    });

    it('does not touch the other sessions of the user', async () => {
      const { u, s } = await setup();
      const other = await session(u.id);
      await refresh(s.raw);
      await ageRotation(s, 60);
      expectSignedOut(await refresh(s.raw), REUSE);
      expect(await familyRevoked(other.familyId)).toBe(false);
      expect((await refresh(other.raw)).status).toBe(200);
    });
  });

  it('of many simultaneous uses exactly one wins', async () => {
    for (const held of [true, false]) {
      const { s } = await setup();
      const lock = held ? await holdRows('SELECT 1 FROM refresh_tokens WHERE id = $1', [s.tokenId]) : undefined;
      const pending = Array.from({ length: 6 }, () => refresh(s.raw));
      await lock?.waiters(4);
      await lock?.release();
      const replies = await Promise.all(pending);
      const winners = replies.filter((r) => r.status === 200);
      expect(winners, replies.map((r) => r.status).join()).toHaveLength(1);
      for (const loser of replies.filter((r) => r.status !== 200)) expectReplay(loser);
      expect(await familyRevoked(s.familyId)).toBe(false);
      expect(await count('refresh_tokens WHERE family_id = $1', [s.familyId])).toBe(2);
      expect((await refresh(winners[0]?.body.refreshToken)).status).toBe(200);
    }
  });
});

describe('cross-site protection of refresh and logout', () => {
  const page = `${CORS_ORIGIN}/projects?x=1`;
  const cases: [string, Record<string, string>, string | null][] = [
    ['no client header', {}, 'Missing required client header'],
    ['a different client header', { 'X-TaskFlow-Client': 'Web' }, 'Missing required client header'],
    ['a foreign origin', { 'X-TaskFlow-Client': 'web', Origin: 'https://evil.example' }, 'Origin not allowed'],
    ['a null origin', { 'X-TaskFlow-Client': 'web', Origin: 'null' }, 'Origin not allowed'],
    ['a foreign origin with a good referer', { 'X-TaskFlow-Client': 'web', Origin: 'https://evil.example', Referer: page }, 'Origin not allowed'],
    ['a lookalike origin', { 'X-TaskFlow-Client': 'web', Origin: `${CORS_ORIGIN}.evil.example` }, 'Origin not allowed'],
    ['a foreign referer', { 'X-TaskFlow-Client': 'web', Referer: 'https://evil.example/x' }, 'Referer origin not allowed'],
    ['a lookalike referer', { 'X-TaskFlow-Client': 'web', Referer: `${CORS_ORIGIN}.evil.example/` }, 'Referer origin not allowed'],
    ['an unparsable referer', { 'X-TaskFlow-Client': 'web', Referer: 'not a url' }, 'Invalid referer header'],
    ['neither origin nor referer', { 'X-TaskFlow-Client': 'web' }, null],
    ['the right origin', { 'X-TaskFlow-Client': 'web', Origin: CORS_ORIGIN }, null],
    ['the right origin with a bad referer', { 'X-TaskFlow-Client': 'web', Origin: CORS_ORIGIN, Referer: 'https://evil.example' }, null],
    ['the right referer', { 'X-TaskFlow-Client': 'web', Referer: page }, null],
  ];
  it.each(cases)('%s', async (_, headers, rejection) => {
    const { s } = await setup();
    for (const [path, success] of [['/auth/refresh', 200], ['/auth/logout', 204]] as const) {
      const current = path === '/auth/logout' ? (await session((await user()).id)).raw : s.raw;
      const res = await post(path, { cookie: current, headers });
      if (rejection === null) {
        expect(res.status, res.text).toBe(success);
      } else {
        expectError(res, 403, 'csrf_rejected', { message: rejection });
        expectCookieUntouched(res);
      }
    }
    if (rejection !== null) expect((await refresh(s.raw)).status).toBe(200);
  });
});

describe('POST /auth/logout', () => {
  it('revokes the session and clears the cookie', async () => {
    const { u, s } = await setup();
    const other = await session(u.id);
    const res = await logout(s.raw);
    expectOk(res, 204);
    expectCookieCleared(res);
    expect(await familyRevoked(s.familyId)).toBe(true);
    expect(await familyRevoked(other.familyId)).toBe(false);
    expectSignedOut(await refresh(s.raw), REUSE);
  });

  it('accepts the token in the body, or one already rotated', async () => {
    const [a, b] = [await setup(), await setup()];
    expectOk(await logout(undefined, { body: { refreshToken: a.s.raw } }), 204);
    expect(await familyRevoked(a.s.familyId)).toBe(true);
    await refresh(b.s.raw);
    expectOk(await logout(b.s.raw), 204);
    expect(await familyRevoked(b.s.familyId)).toBe(true);
  });

  it('prefers the cookie, and succeeds with an unknown token', async () => {
    const { s } = await setup();
    const res = await logout('unknown', { body: { refreshToken: s.raw } });
    expectOk(res, 204);
    expectCookieCleared(res);
    expect(await familyRevoked(s.familyId)).toBe(false);
  });

  it('is idempotent, keeps the first revocation time, and is not rate limited', async () => {
    const { s } = await setup();
    await logout(s.raw);
    const { revoked_at } = await row('refresh_token_families', s.familyId);
    const ip = uniqueIp();
    for (const res of await Promise.all(Array.from({ length: 35 }, () => logout(s.raw, { ip })))) {
      expect(res.status).toBe(204);
      expect(res.headers.has('ratelimit')).toBe(false);
    }
    expect((await row('refresh_token_families', s.familyId)).revoked_at).toEqual(revoked_at);
  });
});

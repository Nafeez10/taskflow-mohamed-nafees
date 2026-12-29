import { describe, expect, it } from 'vitest';
import { bool, expectCookieCleared, expectCookieUntouched, expectError, expectInvalid, expectOk, shape, str } from '../src/assert.js';
import { count, holdRows, one, q } from '../src/db.js';
import { get, post, type Reply } from '../src/http.js';
import { familyRevoked, PASSWORD, resetToken, row, session, uid, user } from '../src/seed.js';

const forgot = (email: string): Promise<Reply> => post('/auth/forgot-password', { body: { email } });
const check = (token: string): Promise<Reply> => post('/auth/reset-password/verify', { body: { token } });
const reset = (token: string, password: string): Promise<Reply> => post('/auth/reset-password', { body: { token, password } });
const login = async (emailOrUsername: string, password: string): Promise<number> =>
  (await post('/auth/login', { body: { emailOrUsername, password } })).status;

const SENT = { sent: true, message: 'If an account exists for that email, we sent a password reset link.' };
const active = (userId: string): Promise<number> =>
  count('password_reset_tokens WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL', [userId]);

describe('POST /auth/forgot-password', () => {
  it('answers alike for known and unknown addresses', async () => {
    const u = await user({ verified: false });
    const known = expectOk(await forgot(` ${u.email.toUpperCase()} `), 200, shape({ sent: bool, message: str }));
    const unknown = expectOk(await forgot(`${uid()}@contract.test`), 200);
    expect(known).toEqual(SENT);
    expect(unknown).toEqual(SENT);
    const t = await one(
      `SELECT used_at, revoked_at, extract(epoch FROM expires_at - now())::float AS ttl
       FROM password_reset_tokens WHERE user_id = $1`, [u.id]);
    expect(t).toMatchObject({ used_at: null, revoked_at: null });
    expect(Math.abs(t.ttl - 1800)).toBeLessThan(30);
  });

  it('issues nothing within 60 seconds of the last link, even a used one', async () => {
    const u = await user();
    const t = await resetToken(u.id, { age: 50, used: true });
    expect(expectOk(await forgot(u.email), 200)).toEqual(SENT);
    expect(await q('SELECT id FROM password_reset_tokens WHERE user_id = $1', [u.id])).toEqual([{ id: t.id }]);
  });

  it('replaces an older link', async () => {
    const u = await user();
    const old = await resetToken(u.id, { age: 65 });
    expect(expectOk(await forgot(u.email), 200)).toEqual(SENT);
    expect(await count('password_reset_tokens WHERE user_id = $1', [u.id])).toBe(2);
    expect(await active(u.id)).toBe(1);
    expect((await row('password_reset_tokens', old.id)).revoked_at).toBeInstanceOf(Date);
    expectError(await check(old.raw), 400, 'reset_token_superseded');
  });

  it('simultaneous requests all answer 200 and issue one link', async () => {
    for (const older of [false, true]) {
      const u = await user();
      const old = older ? await resetToken(u.id, { age: 65 }) : undefined;
      const lock = old ? await holdRows('SELECT 1 FROM password_reset_tokens WHERE id = $1', [old.id]) : undefined;
      const pending = Array.from({ length: 5 }, () => forgot(u.email));
      await lock?.waiters(3);
      await lock?.release();
      for (const res of await Promise.all(pending)) expect(expectOk(res, 200)).toEqual(SENT);
      expect(await active(u.id)).toBe(1);
      expect(await count('password_reset_tokens WHERE user_id = $1', [u.id])).toBe(older ? 2 : 1);
    }
  });

  it('validates the address', async () => {
    for (const body of [{}, { email: 'nope' }, { email: 5 }, { email: null }]) {
      expectInvalid(await post('/auth/forgot-password', { body }), 'email');
    }
  });
});

describe('reset tokens', () => {
  it('are checked without being consumed', async () => {
    const u = await user();
    const t = await resetToken(u.id);
    for (let i = 0; i < 2; i++) {
      expect(expectOk(await check(` ${t.raw} `), 200, shape({ valid: bool, email: str }))).toEqual({ valid: true, email: u.email });
    }
    expect(await active(u.id)).toBe(1);
  });

  it.each([
    ['superseded', { revoked: true, used: true, expiresIn: -5 }, 'A newer password reset link was requested. Please use the latest link in your inbox.'],
    ['used', { used: true, expiresIn: -5 }, 'This password reset link has already been used.'],
    ['expired', { expiresIn: -1 }, 'This password reset link has expired. Please request a new one.'],
  ])('that are %s are refused by both endpoints', async (state, o, message) => {
    const u = await user();
    const { password_hash } = await row('users', u.id);
    const t = await resetToken(u.id, o);
    const s = await session(u.id);
    for (const res of [await check(t.raw), await reset(t.raw, 'another-password')]) {
      expectError(res, 400, `reset_token_${state}`, { message });
      expectCookieUntouched(res);
    }
    expect((await row('users', u.id)).password_hash).toBe(password_hash);
    expect(await familyRevoked(s.familyId)).toBe(false);
  });

  it('that are unknown are 404', async () => {
    const message = 'Invalid password reset token';
    expectError(await check('unknown-token-1234'), 404, 'not found', { message });
    expectError(await reset('unknown-token-1234', 'another-password'), 404, 'not found', { message });
  });

  it('and passwords are validated first', async () => {
    const t = await resetToken((await user()).id);
    expectInvalid(await post('/auth/reset-password/verify', { body: { token: 'short' } }), 'token');
    expectInvalid(await post('/auth/reset-password', { body: {} }), 'password', 'token');
    expectInvalid(await reset(t.raw, 'short'), 'password');
    expectInvalid(await reset(t.raw, 'p'.repeat(129)), 'password');
    expectInvalid(await post('/auth/reset-password', { body: { token: t.raw, password: 12345678 } }), 'password');
    expect((await check(t.raw)).status).toBe(200);
  });
});

describe('POST /auth/reset-password', () => {
  it('sets the password, verifies the email, ends every session and consumes the token', async () => {
    const [u, bystander] = [await user({ verified: false }), await user()];
    const sessions = [await session(u.id), await session(u.id)];
    const unrelated = await session(bystander.id);
    const t = await resetToken(u.id);
    // Spaces are part of the password.
    const res = await reset(` ${t.raw} `, '  new secret  ');
    expect(expectOk(res, 200, shape({ reset: bool }))).toEqual({ reset: true });
    expectCookieCleared(res);

    const after = await row('users', u.id);
    expect(after.email_verified_at).toBeInstanceOf(Date);
    expect(Date.now() - after.updated_at.getTime()).toBeLessThan(60_000);
    for (const s of sessions) expect(await familyRevoked(s.familyId)).toBe(true);
    expect(await familyRevoked(unrelated.familyId)).toBe(false);
    expect((await row('password_reset_tokens', t.id)).used_at).toBeInstanceOf(Date);
    expect((await get('/organizations', { token: u.token })).status).toBe(200);

    expect(await login(u.email, '  new secret  ')).toBe(200);
    expect(await login(u.email, 'new secret')).toBe(401);
    expect(await login(u.email, PASSWORD)).toBe(401);
    expectError(await reset(t.raw, 'another-password'), 400, 'reset_token_used');
  });

  it('keeps the original verification date', async () => {
    const u = await user();
    const before = (await row('users', u.id)).email_verified_at;
    expect((await reset((await resetToken(u.id)).raw, 'new-password')).status).toBe(200);
    expect((await row('users', u.id)).email_verified_at).toEqual(before);
  });

  it('handles passwords over 72 bytes', async () => {
    const u = await user();
    const long = `${'a'.repeat(71)}ézzz`;
    expect((await reset((await resetToken(u.id)).raw, long)).status).toBe(200);
    expect(await login(u.email, long)).toBe(200);
  });

  it('lets one of two simultaneous uses win', async () => {
    const u = await user();
    const t = await resetToken(u.id);
    const passwords = ['first-password', 'second-password'];
    const replies = await Promise.all(passwords.map((p) => reset(t.raw, p)));
    expect(replies.map((r) => r.status).sort()).toEqual([200, 400]);
    for (const [i, res] of replies.entries()) {
      if (res.status === 400) {
        expectError(res, 400, 'reset_token_used');
        expectCookieUntouched(res);
      }
      expect(await login(u.email, passwords[i] ?? '')).toBe(res.status === 200 ? 200 : 401);
    }
  });
});

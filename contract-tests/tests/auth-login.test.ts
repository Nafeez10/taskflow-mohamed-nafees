import { describe, expect, it } from 'vitest';
import {
  expectCookieSet, expectCookieUntouched, expectError, expectInvalid, expectInvalidSome, expectOk, SESSION, shape, bool, str, int, USER,
} from '../src/assert.js';
import { count, one, q } from '../src/db.js';
import { get, post, type Json, type Reply } from '../src/http.js';
import { decodeJwt } from '../src/jwt.js';
import { invitation, org, PASSWORD, project, sha256, uid, user, verificationToken } from '../src/seed.js';

const register = (body: object, headers?: Record<string, string>): Promise<Reply> =>
  post('/auth/register', { body, ...(headers ? { headers } : {}) });
const login = (emailOrUsername: string, password: string): Promise<Reply> =>
  post('/auth/login', { body: { emailOrUsername, password } });

function account(): { name: string; username: string; email: string; password: string } {
  const username = `r${uid()}`;
  return { name: 'New Person', username, email: `${username}@contract.test`, password: PASSWORD };
}

async function expectSession(res: Reply, status: number, u: { id?: string; email: string }): Promise<Json> {
  const body = expectOk(res, status, SESSION);
  expectCookieSet(res, body.refreshToken);

  const jwt = decodeJwt(body.accessToken);
  expect(jwt.validSignature).toBe(true);
  expect(jwt.header.alg).toBe('HS256');
  expect(Object.keys(jwt.claims).sort()).toEqual(['email', 'exp', 'iat', 'sub']);
  expect(jwt.claims).toMatchObject({ sub: body.user.id, email: u.email });
  expect(jwt.claims.exp - jwt.claims.iat).toBe(900);

  // Stored as plain sha256 hex, so that either backend can redeem the other's tokens.
  const stored = await one(
    `SELECT f.user_id, f.revoked_at AS family_revoked, t.revoked_at, t.replaced_by_id,
            extract(epoch FROM t.expires_at - now())::float AS ttl
     FROM refresh_tokens t JOIN refresh_token_families f ON f.id = t.family_id WHERE t.token_hash = $1`,
    [sha256(body.refreshToken)],
  );
  expect(stored).toMatchObject({ user_id: body.user.id, family_revoked: null, revoked_at: null, replaced_by_id: null });
  expect(stored.ttl).toBeGreaterThan(7 * 86_400 - 60);
  expect(stored.ttl).toBeLessThanOrEqual(7 * 86_400 + 5);
  return body;
}

describe('POST /auth/register', () => {
  it('creates an unverified account with a session and one verification token', async () => {
    const a = account();
    const res = await register({ ...a, name: '  New Person ', username: ` ${a.username} `, email: ` ${a.email.toUpperCase()} ` });
    const body = await expectSession(res, 201, a);
    expect(body.user).toMatchObject({ name: a.name, username: a.username, email: a.email, email_verified: false });
    expect((await get('/auth/me', { token: body.accessToken })).body).toEqual(body.user);

    const stored = await one('SELECT * FROM users WHERE id = $1', [body.user.id]);
    expect(stored).toMatchObject({ name: a.name, username: a.username, email: a.email, email_verified_at: null });
    expect(stored.password_hash).toMatch(/^\$2[aby]\$12\$/);
    const verify = await one(
      `SELECT used_at, revoked_at, extract(epoch FROM expires_at - now())::float AS ttl
       FROM email_verification_tokens WHERE user_id = $1`, [body.user.id]);
    expect(verify).toMatchObject({ used_at: null, revoked_at: null });
    expect(Math.abs(verify.ttl - 86_400)).toBeLessThan(60);
  });

  it('records the user agent, cut to the column width', async () => {
    const res = await register(account(), { 'User-Agent': 'A'.repeat(300) });
    const { user_agent } = await one('SELECT user_agent FROM refresh_token_families WHERE user_id = $1', [res.body.user.id]);
    expect(user_agent).toBe('A'.repeat(255));
  });

  it('rejects a taken email or username before a race can happen', async () => {
    const u = await user();
    const taken = { message: 'Validation failed' };
    const byEmail = await register({ ...account(), email: u.email.toUpperCase() });
    expectError(byEmail, 400, 'validation failed', { ...taken, fields: ['email'] });
    expect(byEmail.body.fields.email).toBe('already in use');
    const byUsername = await register({ ...account(), username: u.username });
    expectError(byUsername, 400, 'validation failed', { ...taken, fields: ['username'] });
    expect(byUsername.body.fields.username).toBe('already in use');
    expectInvalid(await register({ ...account(), email: u.email, username: u.username }), 'email');
    expectCookieUntouched(byEmail);
  });

  it('two simultaneous registrations create one account', async () => {
    for (const same of ['email', 'username'] as const) {
      const [a, b] = [account(), account()];
      const replies = await Promise.all([register(a), register({ ...b, [same]: a[same] })]);
      const [winner, loser] = replies.sort((x, y) => x.status - y.status) as [Reply, Reply];
      expect(winner.status).toBe(201);
      // 409 when both passed the pre-check, 400 when the loser arrived late enough to see the winner.
      expect([400, 409], loser.text).toContain(loser.status);
      expectError(loser, loser.status, 'validation failed', { fields: [same] });
      expect(loser.body.fields[same]).toBe('already in use');
      expectCookieUntouched(loser);
      expect(await count(`users WHERE ${same} = $1`, [a[same]])).toBe(1);
      // The loser, whichever it was, leaves nothing behind.
      expect(await count('users WHERE email = ANY($1) OR username = ANY($2)', [[a.email, b.email], [a.username, b.username]])).toBe(1);
    }
  });

  describe('with an invitation token', () => {
    const invited = async (o: Parameters<typeof invitation>[3] = {}): Promise<{ a: ReturnType<typeof account>; inv: { id: string; raw: string } }> => {
      const owner = await user();
      const p = await project((await org(owner)).id, owner);
      const a = account();
      return { a, inv: await invitation(p.id, owner, a.email, o) };
    };

    it('for the same address verifies the email but does not accept the invitation', async () => {
      const { a, inv } = await invited();
      const body = await expectSession(await register({ ...a, inviteToken: ` ${inv.raw} ` }), 201, a);
      expect(body.user.email_verified).toBe(true);
      expect(await count('email_verification_tokens WHERE user_id = $1', [body.user.id])).toBe(0);
      expect((await one('SELECT status FROM project_invitations WHERE id = $1', [inv.id])).status).toBe('PENDING');
      expect(await count('organization_members WHERE user_id = $1', [body.user.id])).toBe(0);
    });

    it('that does not apply registers normally, unverified', async () => {
      const [expired, revoked, other] = await Promise.all([
        invited({ expiresIn: -5 }), invited({ status: 'REVOKED' }), invited(),
      ]);
      for (const body of [
        { ...expired.a, inviteToken: expired.inv.raw },
        { ...revoked.a, inviteToken: revoked.inv.raw },
        { ...account(), inviteToken: other.inv.raw },
        { ...account(), inviteToken: 'unknown-invitation-token' },
      ]) {
        const res = await register(body);
        expect(expectOk(res, 201, SESSION).user.email_verified).toBe(false);
        expect(await count('email_verification_tokens WHERE user_id = $1', [res.body.user.id])).toBe(1);
      }
    });
  });

  const bad: [string, object, string[]][] = [
    ['nothing', {}, ['name', 'username', 'email', 'password']],
    ['a one-letter name', { name: ' a ' }, ['name']],
    ['a 121-character name', { name: 'a'.repeat(121) }, ['name']],
    ['a numeric name', { name: 12345 }, ['name']],
    ['a null name', { name: null }, ['name']],
    ['a short username', { username: 'ab' }, ['username']],
    ['a 31-character username', { username: 'a'.repeat(31) }, ['username']],
    ['an uppercase username', { username: 'Alice' }, ['username']],
    ['a username with a space', { username: 'al ice' }, ['username']],
    ['a username with a trailing line break inside', { username: 'ali\nce' }, ['username']],
    ['a non-ASCII username', { username: 'aliçe' }, ['username']],
    ['a 7-character password', { password: '1234567' }, ['password']],
    ['a 129-character password', { password: 'p'.repeat(129) }, ['password']],
    ['a numeric password', { password: 123456789 }, ['password']],
    ['a boolean email', { email: true }, ['email']],
    ['an address over 255 characters', { email: `${'a'.repeat(250)}@b.com` }, ['email']],
    ['a short invitation token', { inviteToken: 'short' }, ['inviteToken']],
    ['a null invitation token', { inviteToken: null }, ['inviteToken']],
    ['several problems', { name: '', username: 5, email: 'x', password: [] }, ['name', 'username', 'email', 'password']],
  ];
  it.each(bad)('rejects %s', async (what, change, fields) => {
    const res = await register(what === 'nothing' ? {} : { ...account(), ...change });
    if (what === 'several problems') expectInvalidSome(res, ...fields);
    else expectInvalid(res, ...fields);
  });
});

describe('email addresses', () => {
  // forgot-password answers 200 for any valid address and is the cheapest way to exercise the rule.
  const send = (email: unknown): Promise<Reply> => post('/auth/forgot-password', { body: { email } });
  it.each([
    'a@b', 'user@localhost', 'plain', '@b.co', 'a@', 'a@@b.co', 'a b@c.co', '.a@b.co', 'a.@b.co', 'a..b@c.co', 'a@b..co',
    'a@-b.co', 'a@.b.co', 'a@b.co.', 'a@b.c', 'a@b.c1', 'a@[127.0.0.1]', '"a"@b.co', 'a!b@c.co', 'ü@b.co', 'a@bücher.de',
    'A <a@b.co>', 'a@b_c.co', '', '   ',
  ])('rejects %j', async (email) => expectInvalid(await send(email), 'email'));
  it.each(["o'neil+tag@sub.example.co.uk", 'A.B-C_D@EXAMPLE.COM', '1@2.io', 'a@b--c.de', ' \u00a0padded@example.com\ufeff '])(
    'accepts %j', async (email) => { expect((await send(email)).status).toBe(200); },
  );
});

describe('POST /auth/login', () => {
  it('accepts the email or username in any case', async () => {
    const u = await user();
    for (const name of [u.email, ` ${u.email.toUpperCase()} `, u.username.toUpperCase()]) {
      const body = await expectSession(await login(name, PASSWORD), 200, u);
      expect(body.user).toMatchObject({ id: u.id, name: u.name, username: u.username, email: u.email, email_verified: true });
    }
    expect(await count('refresh_token_families WHERE user_id = $1', [u.id])).toBe(3);
  });

  it('works before the email is verified', async () => {
    const u = await user({ verified: false });
    const body = await expectSession(await login(u.email, PASSWORD), 200, u);
    expect(body.user.email_verified).toBe(false);
  });

  it('does not say which part was wrong', async () => {
    const u = await user();
    for (const res of [
      await login(u.email, `${PASSWORD}x`), await login(u.email, ` ${PASSWORD} `), await login(`no-${u.email}`, PASSWORD),
    ]) {
      expectError(res, 401, 'unauthorized', { message: 'Invalid credentials' });
      expectCookieUntouched(res);
    }
    expect(await count('refresh_token_families WHERE user_id = $1', [u.id])).toBe(0);
  });

  it('validates its input', async () => {
    expectInvalid(await post('/auth/login', { body: {} }), 'emailOrUsername', 'password');
    expectInvalid(await login('  ', ''), 'emailOrUsername', 'password');
    expectInvalidSome(await post('/auth/login', { body: { emailOrUsername: 5, password: 5 } }), 'emailOrUsername', 'password');
    expectInvalid(await post('/auth/login', { body: { emailOrUsername: 'x', password: null } }), 'password');
    // A single space is a password like any other: it is not trimmed away.
    expectError(await login('nobody-here', ' '), 401, 'unauthorized');
  });
});

describe('passwords over 72 bytes', () => {
  const prefix = 'a'.repeat(71);
  const long = `${prefix}ézzz`; // the 72-byte limit falls inside "é"

  it('can be used to register and log in', async () => {
    const a = { ...account(), password: long };
    await expectSession(await register(a), 201, a);
    await expectSession(await login(a.email, long), 200, a);
    // bcrypt only sees 72 bytes, so the rest does not matter, but everything before it does.
    expect((await login(a.email, `${prefix}é-other`)).status).toBe(200);
    expect((await login(a.email, `${prefix}ezzz`)).status).toBe(401);
    expect((await login(a.email, prefix)).status).toBe(401);
  });

  it('hashed by the Node backend still verify', async () => {
    const u = await user({ hash: '$2b$12$QQwc5okngSTEYWFaI/7teeBJ1Koo8RhlMTZicQ8g7jg73dN4iBCy6' });
    expect((await login(u.email, long)).status).toBe(200);
    expect((await login(u.email, prefix)).status).toBe(401);
  });

  it('may have 128 characters, however many bytes that is', async () => {
    const a = { ...account(), password: 'é'.repeat(128) };
    expect((await register(a)).status).toBe(201);
    expect((await login(a.email, a.password)).status).toBe(200);
  });
});

describe('GET /auth/me', () => {
  it('returns the profile, verified or not', async () => {
    for (const verified of [true, false]) {
      const u = await user({ verified });
      const body = expectOk(await get('/auth/me', { token: u.token }), 200, USER);
      expect(body).toMatchObject({ id: u.id, name: u.name, username: u.username, email: u.email, email_verified: verified });
    }
  });
});

describe('email verification', () => {
  const RESULT = shape({ verified: bool, already_verified: bool, email: str });
  const verify = (token: string): Promise<Reply> => post('/auth/verify-email', { body: { token } });

  it('marks the token used and the user verified', async () => {
    const u = await user({ verified: false });
    const t = await verificationToken(u.id);
    const body = expectOk(await verify(` ${t.raw} `), 200, RESULT);
    expect(body).toEqual({ verified: true, already_verified: false, email: u.email });
    const after = await one(
      `SELECT u.email_verified_at, u.updated_at > now() - interval '1 minute' AS touched, t.used_at, t.revoked_at
       FROM users u JOIN email_verification_tokens t ON t.user_id = u.id WHERE u.id = $1`, [u.id]);
    expect(after.email_verified_at).toBeInstanceOf(Date);
    expect(after.used_at).toEqual(after.email_verified_at);
    expect(after).toMatchObject({ touched: true, revoked_at: null });
    expect((await verify(t.raw)).body).toEqual({ verified: true, already_verified: true, email: u.email });
  });

  it('succeeds for a verified user whatever state the token is in', async () => {
    const u = await user();
    const before = await one('SELECT * FROM users WHERE id = $1', [u.id]);
    for (const o of [{ revoked: true }, { used: true }, { expiresIn: -5 }]) {
      const t = await verificationToken(u.id, o);
      expect((await verify(t.raw)).body).toEqual({ verified: true, already_verified: true, email: u.email });
      await q('UPDATE email_verification_tokens SET revoked_at = now() WHERE id = $1', [t.id]);
    }
    expect(await one('SELECT * FROM users WHERE id = $1', [u.id])).toEqual(before);
  });

  it.each([
    ['superseded', { revoked: true, used: true, expiresIn: -5 }, 'A newer verification email was requested. Please use the latest link in your inbox.'],
    ['used', { used: true, expiresIn: -5 }, 'This verification link has already been used.'],
    ['expired', { expiresIn: -1 }, 'This verification link has expired. Please request a new one.'],
  ])('rejects a token that is %s', async (state, o, message) => {
    const u = await user({ verified: false });
    const t = await verificationToken(u.id, o);
    expectError(await verify(t.raw), 400, `verification_token_${state}`, { message });
    expect((await one('SELECT email_verified_at FROM users WHERE id = $1', [u.id])).email_verified_at).toBeNull();
  });

  it('rejects unknown and malformed tokens', async () => {
    expectError(await verify('unknown-token-1234'), 404, 'not found', { message: 'Invalid verification token' });
    for (const body of [{}, { token: '' }, { token: '  short-token   ' }, { token: 1234567890123456 }, { token: null }]) {
      expectInvalid(await post('/auth/verify-email', { body }), 'token');
    }
  });
});

describe('verification status and resending', () => {
  const STATUS = shape({ email_verified: bool, email: str, retry_after_seconds: int });
  const RESENT = shape({ sent: bool, already_verified: bool, retry_after_seconds: int });
  const status = async (token: string): Promise<Json> => expectOk(await get('/auth/verification-status', { token }), 200, STATUS);
  const resend = (token: string): Promise<Reply> => post('/auth/resend-verification', { token });

  it('a verified user has nothing to do', async () => {
    const u = await user();
    await verificationToken(u.id, { age: 5 });
    expect(await status(u.token)).toEqual({ email_verified: true, email: u.email, retry_after_seconds: 0 });
    expect(expectOk(await resend(u.token), 200, RESENT)).toEqual({ sent: false, already_verified: true, retry_after_seconds: 0 });
    expect(await count('email_verification_tokens WHERE user_id = $1', [u.id])).toBe(1);
  });

  it('counts down 60 seconds from the latest token, used or not', async () => {
    const u = await user({ verified: false });
    expect(await status(u.token)).toEqual({ email_verified: false, email: u.email, retry_after_seconds: 0 });
    await verificationToken(u.id, { age: 300, revoked: true });
    expect((await status(u.token)).retry_after_seconds).toBe(0);
    await verificationToken(u.id, { age: 20, revoked: true });
    const { retry_after_seconds: left } = await status(u.token);
    expect(left).toBeGreaterThan(30);
    expect(left).toBeLessThanOrEqual(40);
    const res = await resend(u.token);
    expectError(res, 429, 'resend_cooldown', { message: /^Please wait \d+s before requesting another verification email\.$/ });
    expect(await count('email_verification_tokens WHERE user_id = $1', [u.id])).toBe(2);
  });

  it('resending supersedes the previous token', async () => {
    const u = await user({ verified: false });
    const old = await verificationToken(u.id, { age: 61 });
    expect(expectOk(await resend(u.token), 200, RESENT)).toEqual({ sent: true, already_verified: false, retry_after_seconds: 60 });
    const rows = await q(
      `SELECT id, revoked_at, extract(epoch FROM expires_at - now())::float AS ttl
       FROM email_verification_tokens WHERE user_id = $1 ORDER BY created_at`, [u.id]);
    expect(rows).toHaveLength(2);
    expect(rows[0].id).toBe(old.id);
    expect(rows[0].revoked_at).toBeInstanceOf(Date);
    expect(rows[1].revoked_at).toBeNull();
    expect(Math.abs(rows[1].ttl - 86_400)).toBeLessThan(60);
    expectError(await post('/auth/verify-email', { body: { token: old.raw } }), 400, 'verification_token_superseded');
    expectError(await resend(u.token), 429, 'resend_cooldown');
  });

  it('simultaneous requests leave exactly one usable token', async () => {
    const u = await user({ verified: false });
    await verificationToken(u.id, { age: 61 });
    const replies = await Promise.all(Array.from({ length: 4 }, () => resend(u.token)));
    const statuses = replies.map((r) => r.status);
    // More than one can succeed: Node may read the cooldown before another request commits, and then
    // supersede that request's brand-new token. An implementation that admits only one passes too.
    expect(statuses).toContain(200);
    // The others see the unique index (409) or the winner's cooldown (429).
    for (const s of statuses.filter((x) => x !== 200)) expect([409, 429]).toContain(s);
    expect(await count('email_verification_tokens WHERE user_id = $1 AND revoked_at IS NULL AND used_at IS NULL', [u.id])).toBe(1);
  });
});

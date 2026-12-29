import { describe, expect, it } from 'vitest';
import {
  ACCEPTED_INVITATION, expectError, expectInvalid, expectInvalidSome, expectOk, ids, INVITATION, list, MY_INVITATION, shape, sorted, VERIFIED_INVITATION,
} from '../src/assert.js';
import { count, one } from '../src/db.js';
import { del, get, post, type Reply } from '../src/http.js';
import { EDITOR, MAINTAINER, ORG_ADMIN, VIEWER } from '../src/permissions.js';
import {
  contributor, invitation, member, NOBODY, org, orgPermissions, project, projectPermissions, row, uid, user, users,
  type Project, type User,
} from '../src/seed.js';

const setup = async (): Promise<{ owner: User; p: Project }> => {
  const owner = await user();
  return { owner, p: await project((await org(owner)).id, owner) };
};
const invite = (p: Project, actor: User, body: unknown): Promise<Reply> =>
  post(`/projects/${p.id}/invitations`, { token: actor.token, body });
const address = (): string => `${uid()}@contract.test`;
const acceptToken = (u: User, token: unknown): Promise<Reply> => post('/invitations/accept', { token: u.token, body: { token } });
const acceptId = (u: User, id: string): Promise<Reply> => post(`/invitations/${id}/accept`, { token: u.token });
const verify = (token: string): Promise<Reply> => get(`/invitations/verify?token=${encodeURIComponent(token)}`);
const ttl = async (id: string): Promise<number> =>
  (await one('SELECT extract(epoch FROM expires_at - now())::float AS s FROM project_invitations WHERE id = $1', [id])).s;
const contributes = (p: Project, u: User): Promise<number> =>
  count('project_contributors WHERE project_id = $1 AND user_id = $2', [p.id, u.id]);
const belongs = (p: Project, u: User): Promise<number> =>
  count('organization_members WHERE organization_id = $1 AND user_id = $2', [p.orgId, u.id]);

describe('inviting', () => {
  it('creates a pending invitation for seven days, as editor by default', async () => {
    const { owner, p } = await setup();
    const email = address();
    const body = expectOk(await invite(p, owner, { email: ` ${email.toUpperCase()} ` }), 201, INVITATION);
    expect(body).toMatchObject({
      project_id: p.id, invitee_email: email, initial_preset: 'EDITOR', status: 'PENDING',
      invited_by: { id: owner.id, name: owner.name, email: owner.email },
    });
    expect(Math.abs((await ttl(body.id)) - 7 * 86_400)).toBeLessThan(60);
    const stored = await row('project_invitations', body.id);
    expect(stored).toMatchObject({ invitee_email: email, accepted_at: null });
    expect(stored.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(expectOk(await invite(p, owner, { email: address(), preset: 'MAINTAINER' }), 201).initial_preset).toBe('MAINTAINER');
  });

  it('refuses owners and contributors, but not mere organization members', async () => {
    const [orgOwner, projectOwner, c, m] = (await users(4)) as [User, User, User, User];
    const o = await org(orgOwner);
    await member(o.id, projectOwner);
    await member(o.id, m);
    const p = await project(o.id, projectOwner);
    await contributor(p, c, VIEWER);
    for (const u of [orgOwner, projectOwner]) {
      expectError(await invite(p, projectOwner, { email: u.email }), 400, 'already_owner', {
        message: 'This person is already the project or organization owner',
      });
    }
    expectError(await invite(p, projectOwner, { email: c.email.toUpperCase() }), 400, 'already_contributor', {
      message: 'This person is already a contributor on this project',
    });
    expectOk(await invite(p, projectOwner, { email: m.email }), 201, INVITATION);
  });

  it('allows one active invitation per address and project', async () => {
    const { owner, p } = await setup();
    const email = address();
    const expired = await invitation(p.id, owner, email, { expiresIn: -5 });
    const replacement = expectOk(await invite(p, owner, { email }), 201, INVITATION);
    expect((await row('project_invitations', expired.id)).status).toBe('EXPIRED');
    expectError(await invite(p, owner, { email: email.toUpperCase() }), 409, 'already_invited', {
      message: 'An active invitation is already pending for this email',
    });
    expectOk(await invite(await project(p.orgId, owner), owner, { email }), 201);
    expectOk(await del(`/projects/${p.id}/invitations/${replacement.id}`, { token: owner.token }), 204);
    expectOk(await invite(p, owner, { email }), 201);
  });

  it('refuses presets beyond the inviter', async () => {
    const { p } = await setup();
    const u = await user();
    await contributor(p, u, ['PROJECT_VIEW', 'PROJECT_MANAGE_MEMBERS', 'TASK_CREATE', 'TASK_EDIT', 'TASK_ASSIGN']);
    expectError(await invite(p, u, { email: address() }), 403, 'privilege_escalation_denied', {
      message: 'Cannot invite contributor with permission TASK_DELETE that you do not hold',
    });
    expectOk(await invite(p, u, { email: address(), preset: 'VIEWER' }), 201);
  });

  it('validates first', async () => {
    const { p } = await setup();
    const u = await user();
    expectInvalid(await invite(p, u, {}), 'email');
    expectInvalidSome(await invite(p, u, { email: 'a@b', preset: 'OWNER' }), 'email', 'preset');
    expectInvalid(await invite(p, u, { email: address(), preset: null }), 'preset');
    expectInvalid(await invite(p, u, { email: address(), preset: 'editor' }), 'preset');
    expectInvalidSome(await invite(p, u, { email: 5, preset: 0 }), 'email', 'preset');
  });
});

describe('listing', () => {
  it('a project shows live pending invitations, newest first', async () => {
    const { owner, p } = await setup();
    const old = await invitation(p.id, owner, address(), { age: 300 });
    const recent = await invitation(p.id, owner, address(), { age: 100 });
    const mid = await invitation(p.id, owner, address(), { age: 200 });
    for (const status of ['ACCEPTED', 'REVOKED', 'EXPIRED'] as const) await invitation(p.id, owner, address(), { status });
    await invitation(p.id, owner, address(), { expiresIn: -5 });
    const body = expectOk(await get(`/projects/${p.id}/invitations`, { token: owner.token }), 200, shape({ invitations: list(INVITATION) }));
    expect(ids(body.invitations)).toEqual([recent.id, mid.id, old.id]);
  });

  it('a user sees their own across organizations, newest first', async () => {
    const [a, b] = [await setup(), await setup()];
    const u = await user();
    const old = await invitation(a.p.id, a.owner, u.email, { age: 200, preset: 'VIEWER' });
    const recent = await invitation(b.p.id, b.owner, u.email, { age: 100 });
    await invitation(a.p.id, a.owner, address());
    await invitation((await project(a.p.orgId, a.owner)).id, a.owner, u.email, { expiresIn: -5 });
    await invitation((await project(a.p.orgId, a.owner)).id, a.owner, u.email, { status: 'REVOKED' });
    const body = expectOk(await get('/invitations/mine', { token: u.token }), 200, shape({ invitations: list(MY_INVITATION) }));
    expect(ids(body.invitations)).toEqual([recent.id, old.id]);
    expect(body.invitations[1]).toMatchObject({
      organization: { id: a.p.orgId }, project: { id: a.p.id, name: a.p.name }, inviter_name: a.owner.name, initial_preset: 'VIEWER',
    });
  });
});

describe('verifying a link', () => {
  it('describes the invitation without signing in', async () => {
    const { owner, p } = await setup();
    const u = await user();
    const known = await invitation(p.id, owner, u.email);
    const unknown = await invitation(p.id, owner, address());
    const body = expectOk(await verify(` ${known.raw} `), 200, VERIFIED_INVITATION);
    expect(body).toMatchObject({
      id: known.id, project_name: p.name, inviter_name: owner.name, invitee_email: u.email, initial_preset: 'EDITOR', account_exists: true,
    });
    expect(expectOk(await verify(unknown.raw), 200).account_exists).toBe(false);
    expectOk(await get(`/invitations/verify?token=${known.raw}`, { token: 'garbage' }), 200);
  });

  it('rejects malformed and unknown tokens', async () => {
    for (const query of ['', '?token=', '?token=short', '?token=%20%20%20%20%20short%20%20%20%20%20%20']) {
      expectInvalid(await get(`/invitations/verify${query}`), 'token');
    }
    expectError(await verify('unknown-token-1234'), 404, 'not found', { message: 'Invitation not found' });
  });
});

describe('unusable invitations', () => {
  it.each([
    ['invite_revoked', { status: 'REVOKED', expiresIn: -5 }, 'This invitation has been revoked'],
    ['invite_already_accepted', { status: 'ACCEPTED', expiresIn: -5 }, 'This invitation was already accepted'],
    ['invite_expired', { status: 'EXPIRED' }, 'This invitation has expired'],
    ['invite_expired', { expiresIn: -1 }, 'This invitation has expired'],
  ] as const)('%s for verify and both ways to accept (%j)', async (code, o, message) => {
    const { owner, p } = await setup();
    const [u, stranger] = [await user(), await user()];
    const inv = await invitation(p.id, owner, u.email, o);
    for (const res of [
      await verify(inv.raw), await acceptToken(u, inv.raw), await acceptId(u, inv.id),
      await acceptId(stranger, inv.id), // the state is checked before the address
    ]) expectError(res, 400, code, { message });
    expect(await contributes(p, u)).toBe(0);
  });
});

describe('accepting', () => {
  it('joins the organization and the project with the preset, by token or by ID', async () => {
    for (const [preset, permissions, by] of [
      ['EDITOR', EDITOR, 'token'], ['MAINTAINER', MAINTAINER, 'id'], ['VIEWER', VIEWER, 'id'],
    ] as const) {
      const { owner, p } = await setup();
      const u = await user();
      const inv = await invitation(p.id, owner, u.email, { preset });
      const res = by === 'token' ? await acceptToken(u, ` ${inv.raw} `) : await acceptId(u, inv.id);
      const body = expectOk(res, 200, ACCEPTED_INVITATION);
      expect(body).toMatchObject({ organization: { id: p.orgId }, project: { id: p.id, name: p.name } });
      const stored = await row('project_invitations', inv.id);
      expect(stored.status).toBe('ACCEPTED');
      expect(stored.accepted_at).toBeInstanceOf(Date);
      expect(stored.updated_at.getTime()).toBeGreaterThan(stored.created_at.getTime());
      expect(await belongs(p, u)).toBe(1);
      expect(await orgPermissions(p.orgId, u.id)).toEqual([]);
      expect(await projectPermissions(p.id, u.id)).toEqual(sorted(permissions));
      expect((await get(`/projects/${p.id}`, { token: u.token })).body.role_label).toBe(preset.toLowerCase());
      expectError(await acceptId(u, inv.id), 400, 'invite_already_accepted');
    }
  });

  it('keeps organization rights but replaces project permissions', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await member(p.orgId, u, ORG_ADMIN, 5000);
    await contributor(p, u, MAINTAINER);
    const before = await one('SELECT * FROM organization_members WHERE organization_id = $1 AND user_id = $2', [p.orgId, u.id]);
    expectOk(await acceptId(u, (await invitation(p.id, owner, u.email, { preset: 'VIEWER' })).id), 200);
    expect(await one('SELECT * FROM organization_members WHERE organization_id = $1 AND user_id = $2', [p.orgId, u.id])).toEqual(before);
    expect(await orgPermissions(p.orgId, u.id)).toEqual(sorted(ORG_ADMIN));
    expect(await projectPermissions(p.id, u.id)).toEqual(VIEWER);
  });

  it('never turns owners into members or contributors', async () => {
    const [orgOwner, projectOwner] = [await user(), await user()];
    const p = await project((await org(orgOwner)).id, projectOwner);
    for (const [u, memberships] of [[orgOwner, 0], [projectOwner, 1]] as const) {
      const inv = await invitation(p.id, orgOwner, u.email);
      expectOk(await acceptId(u, inv.id), 200, ACCEPTED_INVITATION);
      expect((await row('project_invitations', inv.id)).status).toBe('ACCEPTED');
      expect([await belongs(p, u), await contributes(p, u)]).toEqual([memberships, 0]);
    }
  });

  it('requires the invited address, in any case', async () => {
    const { owner, p } = await setup();
    const [u, stranger] = [await user(), await user()];
    const inv = await invitation(p.id, owner, u.email.toUpperCase());
    for (const res of [await acceptToken(stranger, inv.raw), await acceptId(stranger, inv.id)]) {
      expectError(res, 403, 'email_mismatch', {
        message: `This invitation was sent to ${u.email.toUpperCase()}. Sign in with that email to accept.`,
      });
    }
    expect((await row('project_invitations', inv.id)).status).toBe('PENDING');
    expectOk(await acceptToken(u, inv.raw), 200);
  });

  it('validates the token', async () => {
    const u = await user();
    for (const token of [undefined, null, '', 'short', 1234567890123456]) expectInvalid(await acceptToken(u, token), 'token');
  });
});

describe('declining', () => {
  const decline = (u: User, id: string): Promise<Reply> => post(`/invitations/${id}/decline`, { token: u.token });

  it('revokes a pending invitation and leaves closed ones alone', async () => {
    const { owner, p } = await setup();
    const u = await user();
    const inv = await invitation(p.id, owner, u.email);
    expectOk(await decline(u, inv.id), 204);
    expect(await row('project_invitations', inv.id)).toMatchObject({ status: 'REVOKED', accepted_at: null });
    for (const status of ['ACCEPTED', 'EXPIRED', 'REVOKED'] as const) {
      const closed = await invitation(p.id, owner, u.email, { status });
      const before = await row('project_invitations', closed.id);
      expectOk(await decline(u, closed.id), 204);
      expect(await row('project_invitations', closed.id)).toEqual(before);
    }
  });

  it('is only for the invited person', async () => {
    const { owner, p } = await setup();
    const inv = await invitation(p.id, owner, address());
    expectError(await decline(owner, inv.id), 403, 'forbidden', { message: 'Cannot decline an invitation sent to another email' });
    expect((await row('project_invitations', inv.id)).status).toBe('PENDING');
  });
});

describe('resending and revoking', () => {
  const resend = (p: Project, u: User, id: string): Promise<Reply> => post(`/projects/${p.id}/invitations/${id}/resend`, { token: u.token });
  const revoke = (p: Project, u: User, id: string): Promise<Reply> => del(`/projects/${p.id}/invitations/${id}`, { token: u.token });

  it('resending issues a new link and expiry, even for an expired invitation', async () => {
    const { owner, p } = await setup();
    for (const expiresIn of [600, -600]) {
      const inv = await invitation(p.id, owner, address(), { expiresIn });
      const before = await row('project_invitations', inv.id);
      const body = expectOk(await resend(p, owner, inv.id), 200, INVITATION);
      expect(body).toMatchObject({ id: inv.id, status: 'PENDING', created_at: before.created_at.toISOString() });
      expect(Math.abs((await ttl(inv.id)) - 7 * 86_400)).toBeLessThan(60);
      const after = await row('project_invitations', inv.id);
      expect(after.token_hash).not.toBe(before.token_hash);
      expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
      expectError(await verify(inv.raw), 404, 'not found');
    }
  });

  it('only pending invitations can be resent', async () => {
    const { owner, p } = await setup();
    for (const status of ['ACCEPTED', 'REVOKED', 'EXPIRED'] as const) {
      const inv = await invitation(p.id, owner, address(), { status });
      expectError(await resend(p, owner, inv.id), 400, 'validation failed', { message: 'Only pending invitations can be resent' });
    }
  });

  it('revoking closes a pending invitation and ignores closed ones', async () => {
    const { owner, p } = await setup();
    const inv = await invitation(p.id, owner, address());
    const accepted = await invitation(p.id, owner, address(), { status: 'ACCEPTED' });
    for (let i = 0; i < 2; i++) expectOk(await revoke(p, owner, inv.id), 204);
    expectOk(await revoke(p, owner, accepted.id), 204);
    expect((await row('project_invitations', inv.id)).status).toBe('REVOKED');
    expect((await row('project_invitations', accepted.id)).status).toBe('ACCEPTED');
  });

  it('an invitation is only found through its own project', async () => {
    const { owner, p } = await setup();
    const foreign = await invitation((await project(p.orgId, owner)).id, owner, address());
    for (const id of [NOBODY, foreign.id]) {
      expectError(await resend(p, owner, id), 404, 'not found', { message: 'Invitation not found' });
      expectError(await revoke(p, owner, id), 404, 'not found', { message: 'Invitation not found' });
    }
    expect((await row('project_invitations', foreign.id)).status).toBe('PENDING');
  });
});

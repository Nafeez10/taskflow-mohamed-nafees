import { describe, expect, it } from 'vitest';
import {
  expectError, expectInvalid, expectInvalidSome, expectMissing, expectOk, ids, list, MEMBER, ORGANIZATION, shape, sorted, USER,
} from '../src/assert.js';
import { count, one, q } from '../src/db.js';
import { call, del, get, patch, post, type Json, type Reply } from '../src/http.js';
import { EDITOR, ORG_ADMIN, ORG_ALL } from '../src/permissions.js';
import {
  contributor, invitation, member, NOBODY, org, orgPermissions, project, projectPermissions, row, task, uid, user, users,
  type Org, type User,
} from '../src/seed.js';

const setup = async (): Promise<{ owner: User; o: Org }> => {
  const owner = await user();
  return { owner, o: await org(owner) };
};
const setPermissions = (o: Org, actor: User, target: string, body: unknown): Promise<Reply> =>
  patch(`/organizations/${o.id}/members/${target}/permissions`, { token: actor.token, body });
const remove = (o: Org, actor: User, target: string): Promise<Reply> =>
  del(`/organizations/${o.id}/members/${target}`, { token: actor.token });

describe('creating organizations', () => {
  const create = async (body: unknown, u?: User): Promise<Reply> =>
    post('/organizations', { token: (u ?? (await user())).token, body });

  it('makes the caller the owner', async () => {
    const u = await user();
    const key = uid();
    const body = expectOk(await create({ name: `  Acme & Söns ${key}!! `, description: ' Tools ' }, u), 201, ORGANIZATION);
    expect(body).toMatchObject({
      name: `Acme & Söns ${key}!!`, slug: `acme-s-ns-${key}`, description: 'Tools', owner_id: u.id, role_label: 'owner',
    });
    expect(sorted(body.my_permissions)).toEqual(sorted(ORG_ALL));
    expect(await row('organizations', body.id)).toMatchObject({ slug: body.slug, owner_id: u.id });
    // Ownership is not a membership row.
    expect(await count('organization_members WHERE organization_id = $1', [body.id])).toBe(0);
  });

  it('gives a repeated name a suffixed slug', async () => {
    const name = `Twin ${uid()}`;
    const first = expectOk(await create({ name }), 201);
    const second = expectOk(await create({ name }), 201);
    expect(first.slug).toBe(name.toLowerCase().replace(' ', '-'));
    expect(second.slug).toMatch(new RegExp(`^${first.slug}-[0-9a-f]{6}$`));
  });

  it('derives a slug from any name', async () => {
    expect(expectOk(await create({ name: '日本語' }), 201).slug).toMatch(/^org(-[0-9a-f]{6})?$/);
    const long = `${uid()}${'x'.repeat(88)}`;
    expect(expectOk(await create({ name: long }), 201).slug).toBe(long.slice(0, 80));
  });

  it('distinguishes absent, empty and null descriptions', async () => {
    expect(expectOk(await create({ name: 'x' }), 201, ORGANIZATION).description).toBeNull();
    expect(expectOk(await create({ name: 'x', description: '  ' }), 201, ORGANIZATION).description).toBe('');
    expectInvalid(await create({ name: 'x', description: null }), 'description');
  });

  it('trims what JavaScript calls whitespace, and only that', async () => {
    expect(expectOk(await create({ name: '\u00a0\ufeff\u2003\t Padded \u2028\u00a0' }), 201).name).toBe('Padded');
    expectInvalid(await create({ name: '\u00a0\ufeff\u3000' }), 'name');
    expect(expectOk(await create({ name: '\u200bKept\u001f' }), 201).name).toBe('\u200bKept\u001f');
  });

  it('measures length after trimming, in UTF-16 units', async () => {
    expectOk(await create({ name: ` ${'n'.repeat(100)} `, description: ` ${'d'.repeat(500)} ` }), 201);
    expectInvalid(await create({ name: 'n'.repeat(101), description: 'd'.repeat(501) }), 'name', 'description');
    expect(expectOk(await create({ name: '😀'.repeat(50) }), 201).name).toBe('😀'.repeat(50));
    expectInvalid(await create({ name: '😀'.repeat(51) }), 'name');
  });

  it.each([{}, { name: '' }, { name: '   ' }, { name: null }, { name: 5 }, { name: 1.5 }, { name: true }, { name: ['x'] }, { name: { a: 1 } }])(
    'rejects %j', async (body) => expectInvalid(await create(body), 'name'));
  it.each([5, true, [], {}])('rejects description %j', async (description) =>
    expectInvalid(await create({ name: 'x', description }), 'description'));
});

describe('reading organizations', () => {
  it('lists owned and joined ones, newest first', async () => {
    const [u, other] = [await user(), await user()];
    const oldest = await org(other, { age: 300 });
    const middle = await org(u, { age: 200 });
    const newest = await org(other, { age: 100 });
    await org(other); // not visible
    await member(oldest.id, u, ['ORG_UPDATE']);
    await member(newest.id, u, ORG_ADMIN);
    const body = expectOk(await get('/organizations', { token: u.token }), 200, shape({ organizations: list(ORGANIZATION) }));
    expect(ids(body.organizations)).toEqual([newest.id, middle.id, oldest.id]);
    expect(body.organizations.map((o: Json) => o.role_label)).toEqual(['admin', 'owner', 'custom']);
    expect(body.organizations[2].my_permissions).toEqual(['ORG_UPDATE']);
  });

  it('is an empty list for a new user', async () => {
    expect(expectOk(await get('/organizations', { token: (await user()).token }), 200)).toEqual({ organizations: [] });
  });

  it('shows one organization as its member sees it', async () => {
    const { o } = await setup();
    const m = await user();
    await member(o.id, m);
    expect(expectOk(await get(`/organizations/${o.id}`, { token: m.token }), 200, ORGANIZATION)).toMatchObject({
      id: o.id, name: o.name, slug: o.slug, description: null, owner_id: o.ownerId, role_label: 'member', my_permissions: [],
    });
    expectOk(await get(`/organizations/${o.id.toUpperCase()}`, { token: m.token }), 200, ORGANIZATION);
  });
});

describe('updating organizations', () => {
  it('changes only what is present, and updated_at', async () => {
    const owner = await user();
    const o = await org(owner, { description: 'Before' });
    const update = async (body: object): Promise<Json> =>
      expectOk(await patch(`/organizations/${o.id}`, { token: owner.token, body }), 200, ORGANIZATION);
    const { created_at } = (await get(`/organizations/${o.id}`, { token: owner.token })).body;
    const first = await update({ name: ' Renamed ' });
    expect(first).toMatchObject({ name: 'Renamed', slug: o.slug, description: 'Before', role_label: 'owner', created_at });
    expect(Date.parse(first.updated_at)).toBeGreaterThan(Date.parse(created_at) + 60_000);
    expect(await update({ description: '' })).toMatchObject({ name: 'Renamed', description: '' });
    expect(await update({ description: 'New' })).toMatchObject({ description: 'New' });
    const last = await update({ description: null });
    expect(last.description).toBeNull();
    expect((await get(`/organizations/${o.id}`, { token: owner.token })).body).toEqual(last);
  });

  it('rejects an empty change and bad values', async () => {
    const { owner, o } = await setup();
    const update = (body: unknown): Promise<Reply> => patch(`/organizations/${o.id}`, { token: owner.token, body });
    expectInvalid(await update({}), 'root');
    expectInvalid(await update({ slug: 'mine' }), 'root');
    expectInvalid(await update({ name: null }), 'name');
    expectInvalid(await update({ name: '  ' }), 'name');
    expectInvalidSome(await update({ name: 'n'.repeat(101), description: 5 }), 'name', 'description');
  });
});

describe('deleting organizations', () => {
  it('takes everything inside along', async () => {
    const { owner, o } = await setup();
    const m = await user();
    await member(o.id, m, ORG_ADMIN);
    const p = await project(o.id, owner);
    await contributor(p, m, EDITOR);
    const t = await task(p.columns.todo, { assignees: [m] });
    const inv = await invitation(p.id, owner, 'x@contract.test');
    expectOk(await del(`/organizations/${o.id}`, { token: owner.token }), 204);
    for (const [table, id] of [['organizations', o.id], ['projects', p.id], ['tasks', t], ['project_invitations', inv.id]]) {
      expect(await count(`${table} WHERE id = $1`, [id]), table).toBe(0);
    }
    expect(await count('organization_members WHERE organization_id = $1', [o.id])).toBe(0);
    expectError(await get(`/organizations/${o.id}`, { token: owner.token }), 404, 'not found', { message: 'Organization not found' });
  });
});

describe('listing members', () => {
  it('shows the owner apart, then members by joining date', async () => {
    const { owner, o } = await setup();
    const [late, early, mid] = (await users(3)) as [User, User, User];
    await member(o.id, late, ORG_ADMIN, 10);
    await member(o.id, early, [], 1000);
    await member(o.id, mid, ['ORG_UPDATE'], 500);
    const body = expectOk(await get(`/organizations/${o.id}/members`, { token: early.token }), 200, shape({ owner: MEMBER, members: list(MEMBER) }));
    expect(body.owner).toMatchObject({ id: owner.id, email: owner.email, role_label: 'owner' });
    expect(sorted(body.owner.permissions)).toEqual(sorted(ORG_ALL));
    // The owner "joined" when the organization was created.
    expect(body.owner.joined_at).toBe((await get(`/organizations/${o.id}`, { token: owner.token })).body.created_at);
    expect(ids(body.members)).toEqual([early.id, mid.id, late.id]);
    expect(body.members.map((m: Json) => m.role_label)).toEqual(['member', 'custom', 'admin']);
    expect(sorted(body.members[2].permissions)).toEqual(sorted(ORG_ADMIN));
  });
});

describe('searching members', () => {
  it('matches name, username or email in any case, including the owner, never outsiders', async () => {
    const key = uid();
    const owner = await user({ name: `Owner ${key}` });
    const o = await org(owner);
    const byUsername = await user({ username: `u-${key}`, email: `${uid()}@contract.test`, name: 'A' });
    const byEmail = await user({ email: `e-${key}@contract.test`, name: 'B' });
    for (const u of [byUsername, byEmail]) await member(o.id, u);
    await user({ name: `Outsider ${key}` });
    const find = async (query: string): Promise<Json> =>
      expectOk(await get(`/organizations/${o.id}/members/search${query}`, { token: byEmail.token }), 200, list(USER));
    const all = sorted([owner.id, byUsername.id, byEmail.id]);
    expect(sorted(ids(await find(`?q=${key}`)))).toEqual(all);
    expect(sorted(ids(await find(`?q=%20${key.toUpperCase()}%20`)))).toEqual(all);
    expect(ids(await find(`?q=U-${key}`))).toEqual([byUsername.id]);
    expect(await find(`?q=${key}zzz`)).toEqual([]);
    for (const blank of ['', '?q=', '?q=%20%20']) expect(await find(blank)).toEqual([]);
  });

  it('treats % and _ as wildcards', async () => {
    const { owner, o } = await setup();
    const key = uid();
    const m = await user({ name: `${key}-x-${key}` });
    await member(o.id, m);
    for (const query of [`${key}%${key}`, `${key}_x_${key}`]) {
      const res = await get(`/organizations/${o.id}/members/search?q=${encodeURIComponent(query)}`, { token: owner.token });
      expect(ids(expectOk(res, 200, list(USER)))).toEqual([m.id]);
    }
  });

  it('returns five at most, and limits the query to 100 characters', async () => {
    const { owner, o } = await setup();
    const key = uid();
    for (let i = 0; i < 7; i++) await member(o.id, await user({ name: `${key} ${i}` }));
    const find = (query: string): Promise<Reply> => get(`/organizations/${o.id}/members/search?q=${query}`, { token: owner.token });
    expect(expectOk(await find(key), 200, list(USER))).toHaveLength(5);
    expect(expectOk(await find('q'.repeat(100)), 200)).toEqual([]);
    expectInvalid(await find('q'.repeat(101)), 'q');
  });
});

describe('changing member permissions', () => {
  it('replaces the whole set; permissions beat the preset', async () => {
    const { owner, o } = await setup();
    const m = await user();
    await member(o.id, m, ['ORG_UPDATE'], 777);
    const joined = (await one('SELECT joined_at FROM organization_members WHERE organization_id = $1 AND user_id = $2', [o.id, m.id])).joined_at;
    for (const [body, permissions, label] of [
      [{ preset: 'ADMIN' }, ORG_ADMIN, 'admin'],
      [{ preset: 'MEMBER' }, [], 'member'],
      [{ permissions: ['ORG_MANAGE_MEMBERS', 'ORG_UPDATE', 'ORG_UPDATE'] }, ['ORG_MANAGE_MEMBERS', 'ORG_UPDATE'], 'custom'],
      [{ preset: 'ADMIN', permissions: ['ORG_UPDATE'] }, ['ORG_UPDATE'], 'custom'],
      [{ permissions: [...ORG_ADMIN].reverse() }, ORG_ADMIN, 'admin'],
      [{ preset: 'ADMIN', permissions: [] }, [], 'member'],
    ] as const) {
      const res = expectOk(await setPermissions(o, owner, m.id, body), 200, MEMBER);
      expect(res).toMatchObject({ id: m.id, role_label: label, joined_at: joined.toISOString() });
      expect(sorted(res.permissions)).toEqual(sorted(permissions));
      expect(await orgPermissions(o.id, m.id)).toEqual(sorted(permissions));
    }
  });

  it('validates the body before looking at who is asking', async () => {
    const { o } = await setup();
    const outsider = await user();
    const send = (body: unknown): Promise<Reply> => setPermissions(o, outsider, NOBODY, body);
    expectInvalid(await send({}), 'root');
    expectInvalid(await send({ preset: 'OWNER' }), 'preset');
    expectInvalid(await send({ preset: 'admin' }), 'preset');
    expectInvalid(await send({ preset: null }), 'preset');
    expectInvalid(await send({ preset: 0 }), 'preset');
    expectInvalid(await send({ permissions: 'ORG_UPDATE' }), 'permissions');
    expectInvalid(await send({ permissions: null }), 'permissions');
    expectInvalidSome(await send({ permissions: ['ORG_UPDATE', 'NOPE', 1] }), 'permissions.1', 'permissions.2');
    const res = await send({ permissions: ['ORG_DELETE'] });
    expectInvalid(res, 'permissions');
    expect(res.body.fields.permissions).toBe('ORG_DELETE cannot be delegated to non-owners');
    expectError(await send({ preset: 'MEMBER' }), 403, 'forbidden', { message: 'You do not have access to this organization' });
  });

  it('a manager cannot grant what they lack, nor drop their own management right', async () => {
    const { o } = await setup();
    const [manager, m] = [await user(), await user()];
    await member(o.id, manager, ['ORG_MANAGE_MEMBERS', 'ORG_UPDATE']);
    await member(o.id, m);
    expectError(await setPermissions(o, manager, m.id, { preset: 'ADMIN' }), 403, 'privilege_escalation_denied', {
      message: /^Cannot grant permission ORG_[A-Z_]+ that you do not hold$/,
    });
    // Escalation is noticed before the target is looked up.
    expectError(await setPermissions(o, manager, NOBODY, { permissions: ['ORG_CREATE_PROJECT'] }), 403, 'privilege_escalation_denied', {
      message: 'Cannot grant permission ORG_CREATE_PROJECT that you do not hold',
    });
    expect(await orgPermissions(o.id, m.id)).toEqual([]);
    expectOk(await setPermissions(o, manager, m.id, { permissions: ['ORG_UPDATE'] }), 200, MEMBER);
    expectError(await setPermissions(o, manager, manager.id, { permissions: ['ORG_UPDATE'] }), 400, 'cannot_revoke_own_admin', {
      message: 'You cannot revoke your own ORG_MANAGE_MEMBERS permission',
    });
    expectOk(await setPermissions(o, manager, manager.id, { permissions: ['ORG_MANAGE_MEMBERS'] }), 200, MEMBER);
  });

  it('nobody can change the owner, and the target must be a member', async () => {
    const { owner, o } = await setup();
    const admin = await user();
    await member(o.id, admin, ORG_ADMIN);
    const message = 'Organization owner permissions cannot be modified';
    for (const actor of [owner, admin]) {
      expectError(await setPermissions(o, actor, owner.id, { preset: 'MEMBER' }), 400, 'cannot_modify_owner', { message });
      expectError(await remove(o, actor, owner.id), 400, 'cannot_modify_owner', { message });
      for (const stranger of [NOBODY, (await user()).id]) {
        expectError(await setPermissions(o, actor, stranger, { preset: 'MEMBER' }), 404, 'not found', { message: 'Organization member not found' });
        expectError(await remove(o, actor, stranger), 404, 'not found', { message: 'Organization member not found' });
      }
    }
  });

  it('with an uppercase user ID', async () => {
    const { owner, o } = await setup();
    const m = await user();
    await member(o.id, m);
    // Accepted difference: both save the change, but Node then answers 404 and Java 200.
    expect([200, 404]).toContain((await setPermissions(o, owner, m.id.toUpperCase(), { preset: 'ADMIN' })).status);
    expect(await orgPermissions(o.id, m.id)).toEqual(sorted(ORG_ADMIN));
  });
});

describe('removing members', () => {
  it('cleans up everything they had in this organization, and nothing elsewhere', async () => {
    const { owner, o } = await setup();
    const [m, colleague] = [await user(), await user()];
    await member(o.id, m, ['ORG_CREATE_PROJECT']);
    const theirs = await project(o.id, m);
    const shared = await project(o.id, owner);
    await contributor(shared, m, EDITOR);
    await contributor(shared, colleague, EDITOR);
    const t = await task(shared.columns.todo, { assignees: [m, colleague] });
    const own = await task(theirs.columns.todo, { assignees: [m] });
    const pending = await invitation(theirs.id, owner, m.email);
    const accepted = await invitation(shared.id, owner, m.email, { status: 'ACCEPTED' });
    const someoneElse = await invitation(shared.id, owner, `${uid()}@contract.test`);

    const elsewhere = await org(owner);
    const far = await project(elsewhere.id, owner);
    await contributor(far, m, EDITOR);
    const farTask = await task(far.columns.todo, { assignees: [m] });
    const farInvitation = await invitation((await project(elsewhere.id, owner)).id, owner, m.email);

    expectOk(await remove(o, owner, m.id), 204);

    const transferred = await row('projects', theirs.id);
    expect(transferred.owner_id).toBe(owner.id);
    expect(transferred.updated_at.getTime()).toBeGreaterThan(transferred.created_at.getTime());
    expect((await row('projects', shared.id)).updated_at).toEqual((await row('projects', shared.id)).created_at);
    const assignees = async (id: string): Promise<string[]> =>
      (await q('SELECT user_id FROM task_assignees WHERE task_id = $1', [id])).map((r) => r.user_id as string);
    expect(await assignees(t)).toEqual([colleague.id]);
    expect(await assignees(own)).toEqual([]);
    expect(await count('project_contributors WHERE project_id = $1 AND user_id = $2', [shared.id, m.id])).toBe(0);
    expect(await projectPermissions(shared.id, m.id)).toEqual([]);
    expect(await projectPermissions(shared.id, colleague.id)).toEqual(sorted(EDITOR));
    expect(await count('organization_members WHERE organization_id = $1 AND user_id = $2', [o.id, m.id])).toBe(0);
    expect(await orgPermissions(o.id, m.id)).toEqual([]);
    const status = async (id: string): Promise<string> => (await row('project_invitations', id)).status;
    expect(await status(pending.id)).toBe('REVOKED');
    expect(await status(accepted.id)).toBe('ACCEPTED');
    expect(await status(someoneElse.id)).toBe('PENDING');

    expect(await assignees(farTask)).toEqual([m.id]);
    expect(await projectPermissions(far.id, m.id)).toEqual(sorted(EDITOR));
    expect(await status(farInvitation.id)).toBe('PENDING');
    expectError(await get(`/organizations/${o.id}`, { token: m.token }), 403, 'forbidden');
    expectError(await remove(o, owner, m.id), 404, 'not found', { message: 'Organization member not found' });
  });

  it('works in an organization without projects, and on oneself', async () => {
    const { o } = await setup();
    const [admin, m] = [await user(), await user()];
    await member(o.id, admin, ORG_ADMIN);
    await member(o.id, m);
    expectOk(await remove(o, admin, m.id), 204);
    expectOk(await remove(o, admin, admin.id), 204);
    expectError(await remove(o, admin, m.id), 403, 'forbidden', { message: 'You do not have access to this organization' });
  });
});

describe('role by permission', () => {
  const roles: [string, readonly string[] | 'owner' | 'outsider'][] = [
    ['owner', 'owner'], ['admin', ORG_ADMIN], ['member', []], ['outsider', 'outsider'],
    ...ORG_ALL.map((p) => [`only ${p}`, [p]] as [string, string[]]),
  ];
  /** Permission needed (null: membership alone), success status, request. */
  const actions: [string, string | null, number, string, string, object?][] = [
    ['read', null, 200, 'GET', ''],
    ['list members', null, 200, 'GET', '/members'],
    ['search members', null, 200, 'GET', '/members/search?q=a'],
    ['list projects', null, 200, 'GET', '/projects'],
    ['update', 'ORG_UPDATE', 200, 'PATCH', '', { name: 'New' }],
    ['delete', 'ORG_DELETE', 204, 'DELETE', ''],
    ['create a project', 'ORG_CREATE_PROJECT', 201, 'POST', '/projects', { name: 'New' }],
    ['change permissions', 'ORG_MANAGE_MEMBERS', 200, 'PATCH', '/members/:target/permissions', { permissions: [] }],
    ['remove a member', 'ORG_MANAGE_MEMBERS', 204, 'DELETE', '/members/:target'],
  ];
  const cells = roles.flatMap(([role, held]) => actions.map((a) => [role, a[0], held, a] as const));

  it.each(cells)('%s: %s', async (_, __, held, [, needed, ok, method, path, body]) => {
    const { owner, o } = await setup();
    const [actor, target] = [held === 'owner' ? owner : await user(), await user()];
    await member(o.id, target);
    if (Array.isArray(held)) await member(o.id, actor, held);
    const res = await call(method, `/organizations/${o.id}${path.replace(':target', target.id)}`, {
      token: actor.token, ...(body ? { body } : {}),
    });
    if (held === 'outsider') {
      expectError(res, 403, 'forbidden', { message: 'You do not have access to this organization' });
    } else if (needed === null || held === 'owner' || held.includes(needed)) {
      expectOk(res, ok);
    } else {
      expectMissing(res, needed);
    }
  });
});

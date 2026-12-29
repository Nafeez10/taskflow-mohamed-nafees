import { describe, expect, it } from 'vitest';
import { COLUMN, expectError, expectInvalid, expectInvalidSome, expectOk, ids, list, MEMBER, PROJECT, shape, sorted } from '../src/assert.js';
import { count, one, q } from '../src/db.js';
import { del, get, patch, post, type Json, type Reply } from '../src/http.js';
import { EDITOR, MAINTAINER, ORG_ADMIN, PROJECT_ALL, VIEWER } from '../src/permissions.js';
import {
  column, contributor, invitation, member, NOBODY, org, project, projectPermissions, row, task, user, users,
  type Project, type User,
} from '../src/seed.js';

const setup = async (): Promise<{ owner: User; p: Project }> => {
  const owner = await user();
  return { owner, p: await project((await org(owner)).id, owner) };
};
const setPermissions = (p: Project, actor: User, target: string, body: unknown): Promise<Reply> =>
  patch(`/projects/${p.id}/members/${target}/permissions`, { token: actor.token, body });
const remove = (p: Project, actor: User, target: string): Promise<Reply> =>
  del(`/projects/${p.id}/contributors/${target}`, { token: actor.token });

describe('creating projects', () => {
  it('adds the three default columns and makes the creator the owner', async () => {
    const o = await org(await user());
    const creator = await user();
    await member(o.id, creator, ['ORG_CREATE_PROJECT']);
    const body = expectOk(await post(`/organizations/${o.id}/projects`, { token: creator.token, body: { name: ' Site ', description: ' New ' } }), 201, PROJECT);
    expect(body).toMatchObject({
      organization_id: o.id, name: 'Site', description: 'New', owner_id: creator.id, contributor_ids: [], role_label: 'owner',
      columns: [
        { id: 'todo', name: 'To Do', isDefault: true, order: 0 },
        { id: 'in_progress', name: 'In Progress', isDefault: true, order: 1 },
        { id: 'done', name: 'Done', isDefault: true, order: 2 },
      ],
    });
    expect(sorted(body.my_permissions)).toEqual(sorted(PROJECT_ALL));
    expect(expectOk(await get(`/projects/${body.id}`, { token: creator.token }), 200, PROJECT)).toEqual(body);
  });

  it('validates like organizations do', async () => {
    const owner = await user();
    const o = await org(owner);
    const create = (body: unknown): Promise<Reply> => post(`/organizations/${o.id}/projects`, { token: owner.token, body });
    expect(expectOk(await create({ name: 'x' }), 201, PROJECT).description).toBeNull();
    expect(expectOk(await create({ name: 'x', description: '' }), 201, PROJECT).description).toBe('');
    expectInvalid(await create({}), 'name');
    expectInvalidSome(await create({ name: 7, description: null }), 'name', 'description');
    expectInvalid(await create({ name: 'n'.repeat(101), description: 'd'.repeat(501) }), 'name', 'description');
  });
});

describe('listing projects of an organization', () => {
  it('shows own and shared ones, or all with ORG_VIEW_ALL_PROJECTS, newest first', async () => {
    const owner = await user();
    const o = await org(owner);
    const [m, admin] = [await user(), await user()];
    await member(o.id, m);
    await member(o.id, admin, ['ORG_VIEW_ALL_PROJECTS']);
    const shared = await project(o.id, owner, { age: 300 });
    const hidden = await project(o.id, owner, { age: 200 });
    const own = await project(o.id, m, { age: 100 });
    await project((await org(m)).id, m); // another organization
    await contributor(shared, m, ['TASK_EDIT', 'PROJECT_VIEW']);
    const see = async (u: User): Promise<Json[]> =>
      expectOk(await get(`/organizations/${o.id}/projects`, { token: u.token }), 200, shape({ projects: list(PROJECT) })).projects;

    const mine = await see(m);
    expect(ids(mine as { id: string }[])).toEqual([own.id, shared.id]);
    expect(mine[0]).toMatchObject({ role_label: 'owner', contributor_ids: [] });
    expect(mine[1]).toMatchObject({ role_label: 'custom', contributor_ids: [m.id] });
    expect(sorted(mine[1].my_permissions)).toEqual(['PROJECT_VIEW', 'TASK_EDIT']);

    const everything = [own.id, hidden.id, shared.id];
    expect(ids((await see(owner)) as { id: string }[])).toEqual(everything);
    const viewed = await see(admin);
    expect(ids(viewed as { id: string }[])).toEqual(everything);
    for (const p of viewed) expect(p).toMatchObject({ role_label: 'viewer', my_permissions: ['PROJECT_VIEW'] });
  });
});

describe('reading a project', () => {
  it('merges the organization-wide view right with contributor permissions', async () => {
    const { owner, p } = await setup();
    const [u, other] = [await user(), await user()];
    await member(p.orgId, u, ORG_ADMIN);
    await contributor(p, u, ['TASK_CREATE']);
    await contributor(p, other, VIEWER);
    const c = await column(p.id, { name: 'Review', position: 3 });
    const body = expectOk(await get(`/projects/${p.id}`, { token: u.token }), 200, PROJECT);
    expect(body).toMatchObject({ id: p.id, organization_id: p.orgId, owner_id: owner.id, role_label: 'custom' });
    expect(sorted(body.my_permissions)).toEqual(['PROJECT_VIEW', 'TASK_CREATE']);
    expect(sorted(body.contributor_ids)).toEqual(sorted([u.id, other.id]));
    expect(body.columns.map((x: Json) => x.id)).toEqual(['todo', 'in_progress', 'done', c.slug]);
  });
});

describe('updating and deleting projects', () => {
  it('changes only what is present', async () => {
    const owner = await user();
    const p = await project((await org(owner)).id, owner, { description: 'Before' });
    const update = (body: unknown): Promise<Reply> => patch(`/projects/${p.id}`, { token: owner.token, body });
    const first = expectOk(await update({ name: ' Renamed ' }), 200, PROJECT);
    expect(first).toMatchObject({ name: 'Renamed', description: 'Before' });
    expect(Date.parse(first.updated_at)).toBeGreaterThan(Date.parse(first.created_at) + 60_000);
    expect(expectOk(await update({ description: '' }), 200, PROJECT)).toMatchObject({ name: 'Renamed', description: '' });
    expect(expectOk(await update({ description: null }), 200, PROJECT).description).toBeNull();
    expectInvalid(await update({}), 'root');
    expectInvalid(await update({ owner_id: NOBODY }), 'root');
    expectInvalid(await update({ name: null }), 'name');
    expectInvalidSome(await update({ name: '', description: 1 }), 'name', 'description');
  });

  it('deleting takes columns, tasks, contributors and invitations along', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, EDITOR);
    await task(p.columns.todo, { assignees: [u] });
    await invitation(p.id, owner, 'x@contract.test');
    expectOk(await del(`/projects/${p.id}`, { token: owner.token }), 204);
    for (const table of ['project_columns', 'project_contributors', 'project_contributor_permissions', 'project_invitations']) {
      expect(await count(`${table} WHERE project_id = $1`, [p.id]), table).toBe(0);
    }
    expect(await count('tasks WHERE column_id = $1', [p.columns.todo])).toBe(0);
    expect(await count('organization_members WHERE organization_id = $1 AND user_id = $2', [p.orgId, u.id])).toBe(1);
    expectError(await get(`/projects/${p.id}`, { token: owner.token }), 404, 'not found');
  });
});

describe('columns', () => {
  it('are appended with a generated ID', async () => {
    const { owner, p } = await setup();
    const add = (body: unknown): Promise<Reply> => post(`/projects/${p.id}/columns`, { token: owner.token, body });
    const first = expectOk(await add({ name: ' Review ' }), 201, COLUMN);
    expect(first).toMatchObject({ name: 'Review', isDefault: false, order: 3 });
    const second = expectOk(await add({ name: 'Review' }), 201, COLUMN);
    expect(second.order).toBe(4);
    expect(second.id).not.toBe(first.id);
    // The visible ID is the slug, not the row's key.
    expect(await count('project_columns WHERE project_id = $1 AND slug = $2', [p.id, first.id])).toBe(1);
    expectOk(await del(`/projects/${p.id}/columns/${first.id}`, { token: owner.token }), 204);
    expect(expectOk(await add({ name: 'n'.repeat(80) }), 201, COLUMN).order).toBe(5);
    for (const body of [{}, { name: ' ' }, { name: 'n'.repeat(81) }, { name: 3 }, { name: null }]) expectInvalid(await add(body), 'name');
  });

  it('move their tasks to To Do when deleted', async () => {
    const { owner, p } = await setup();
    const c = await column(p.id);
    const moved = [await task(c.id, { position: 4 }), await task(c.id, { position: 7 })];
    const bystander = await task(p.columns.todo, { position: 1 });
    expectOk(await del(`/projects/${p.id}/columns/${c.slug}`, { token: owner.token }), 204);
    expect(await count('project_columns WHERE id = $1', [c.id])).toBe(0);
    for (const [id, position] of [[moved[0], 4], [moved[1], 7]] as [string, number][]) {
      const t = await row('tasks', id);
      expect(t).toMatchObject({ column_id: p.columns.todo, position });
      expect(t.updated_at.getTime()).toBeGreaterThan(t.created_at.getTime() + 60_000);
    }
    const still = await row('tasks', bystander);
    expect(still.updated_at).toEqual(still.created_at);
  });

  it('cannot be deleted when default, unknown or in another project', async () => {
    const { owner, p } = await setup();
    const foreign = await column((await project(p.orgId, owner)).id);
    const c = await column(p.id);
    const remove = (id: string): Promise<Reply> => del(`/projects/${p.id}/columns/${id}`, { token: owner.token });
    for (const id of ['todo', 'in_progress', 'done']) {
      expectError(await remove(id), 400, 'cannot_delete_default', { message: 'Default columns cannot be deleted' });
    }
    // The row's own key is not an ID the API knows.
    for (const id of ['nope', foreign.slug, c.id, 'x'.repeat(64)]) {
      expectError(await remove(id), 404, 'not found', { message: 'Column not found' });
    }
    expectInvalid(await remove('x'.repeat(65)), 'columnId');
  });
});

describe('project members', () => {
  it('are listed by joining date, apart from the owner', async () => {
    const { owner, p } = await setup();
    const [late, early] = (await users(2)) as [User, User];
    await contributor(p, late, MAINTAINER, 10);
    await contributor(p, early, VIEWER, 1000);
    const body = expectOk(await get(`/projects/${p.id}/members`, { token: early.token }), 200, shape({ owner: MEMBER, contributors: list(MEMBER) }));
    expect(body.owner).toMatchObject({ id: owner.id, role_label: 'owner' });
    expect(sorted(body.owner.permissions)).toEqual(sorted(PROJECT_ALL));
    expect(body.owner.joined_at).toBe((await row('projects', p.id)).created_at.toISOString());
    expect(ids(body.contributors)).toEqual([early.id, late.id]);
    expect(body.contributors.map((c: Json) => c.role_label)).toEqual(['viewer', 'maintainer']);
  });

  it('get exactly the requested permissions plus PROJECT_VIEW', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, []);
    for (const [body, permissions, label] of [
      [{ preset: 'MAINTAINER' }, MAINTAINER, 'maintainer'],
      [{ preset: 'EDITOR' }, EDITOR, 'editor'],
      [{ preset: 'VIEWER' }, VIEWER, 'viewer'],
      [{ permissions: ['TASK_EDIT', 'TASK_EDIT'] }, ['PROJECT_VIEW', 'TASK_EDIT'], 'custom'],
      [{ preset: 'MAINTAINER', permissions: [] }, VIEWER, 'viewer'],
      [{ permissions: EDITOR.filter((x) => x !== 'PROJECT_VIEW') }, EDITOR, 'editor'],
    ] as const) {
      const res = expectOk(await setPermissions(p, owner, u.id, body), 200, MEMBER);
      expect(res).toMatchObject({ id: u.id, role_label: label });
      expect(sorted(res.permissions)).toEqual(sorted(permissions));
      expect(await projectPermissions(p.id, u.id)).toEqual(sorted(permissions));
    }
  });

  it('permission changes are validated first', async () => {
    const { p } = await setup();
    const outsider = await user();
    const send = (body: unknown): Promise<Reply> => setPermissions(p, outsider, NOBODY, body);
    expectInvalid(await send({}), 'root');
    expectInvalid(await send({ preset: 'ADMIN' }), 'preset');
    expectInvalid(await send({ preset: 1 }), 'preset');
    expectInvalid(await send({ permissions: ['PROJECT_VIEW', 'ORG_UPDATE'] }), 'permissions.1');
    const res = await send({ permissions: ['PROJECT_DELETE'] });
    expectInvalid(res, 'permissions');
    expect(res.body.fields.permissions).toBe('PROJECT_DELETE cannot be delegated to non-owners');
    expectError(await send({ preset: 'VIEWER' }), 403, 'forbidden', { message: 'You do not have access to this project' });
  });

  it('a manager cannot escalate or drop their own management right', async () => {
    const { p } = await setup();
    const [manager, u] = [await user(), await user()];
    await contributor(p, manager, ['PROJECT_VIEW', 'PROJECT_MANAGE_MEMBERS', 'TASK_EDIT']);
    await contributor(p, u, VIEWER);
    expectError(await setPermissions(p, manager, NOBODY, { permissions: ['TASK_DELETE'] }), 403, 'privilege_escalation_denied', {
      message: 'Cannot grant permission TASK_DELETE that you do not hold',
    });
    expectError(await setPermissions(p, manager, u.id, { preset: 'EDITOR' }), 403, 'privilege_escalation_denied');
    expect(await projectPermissions(p.id, u.id)).toEqual(VIEWER);
    expectOk(await setPermissions(p, manager, u.id, { permissions: ['TASK_EDIT'] }), 200, MEMBER);
    expectError(await setPermissions(p, manager, manager.id, { preset: 'VIEWER' }), 400, 'cannot_revoke_own_admin', {
      message: 'You cannot revoke your own PROJECT_MANAGE_MEMBERS permission',
    });
  });

  it('neither the project owner nor the organization owner can be changed or removed', async () => {
    const [orgOwner, projectOwner, maintainer] = (await users(3)) as [User, User, User];
    const o = await org(orgOwner);
    await member(o.id, projectOwner);
    const p = await project(o.id, projectOwner);
    await contributor(p, maintainer, MAINTAINER);
    const message = 'Project or organization owner permissions cannot be modified';
    for (const actor of [orgOwner, projectOwner, maintainer]) {
      for (const target of [orgOwner, projectOwner]) {
        expectError(await setPermissions(p, actor, target.id, { preset: 'VIEWER' }), 400, 'cannot_modify_owner', { message });
        expectError(await remove(p, actor, target.id), 400, 'cannot_modify_owner', { message });
      }
    }
  });

  it('only contributors can be changed or removed, not mere organization members', async () => {
    const { owner, p } = await setup();
    const m = await user();
    await member(p.orgId, m, ORG_ADMIN);
    for (const target of [m.id, NOBODY]) {
      expectError(await setPermissions(p, owner, target, { preset: 'VIEWER' }), 404, 'not found', { message: 'Project contributor not found' });
      expectError(await remove(p, owner, target), 404, 'not found', { message: 'Project contributor not found' });
    }
  });

  it('with an uppercase user ID', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, VIEWER);
    // Accepted difference: Java compares by value (200). Unlike for organizations, Node changes nothing here.
    const res = await setPermissions(p, owner, u.id.toUpperCase(), { preset: 'EDITOR' });
    expect([200, 404]).toContain(res.status);
    expect(await projectPermissions(p.id, u.id)).toEqual(sorted(res.status === 200 ? EDITOR : VIEWER));
  });

  it('lose their assignments in this project only when removed', async () => {
    const { owner, p } = await setup();
    const other = await project(p.orgId, owner);
    const [u, colleague] = [await user(), await user()];
    for (const x of [p, other]) await contributor(x, u, MAINTAINER);
    await contributor(p, colleague, EDITOR);
    const here = await task(p.columns.done, { assignees: [u, colleague] });
    const there = await task(other.columns.todo, { assignees: [u] });
    // Anyone who manages members may remove themselves.
    expectOk(await remove(p, u, u.id), 204);
    const left = async (id: string): Promise<Json[]> => q('SELECT user_id FROM task_assignees WHERE task_id = $1', [id]);
    expect(await left(here)).toEqual([{ user_id: colleague.id }]);
    expect(await left(there)).toEqual([{ user_id: u.id }]);
    expect(await projectPermissions(p.id, u.id)).toEqual([]);
    expect(await projectPermissions(other.id, u.id)).toEqual(sorted(MAINTAINER));
    expect(await count('organization_members WHERE organization_id = $1 AND user_id = $2', [p.orgId, u.id])).toBe(1);
    expect((await one('SELECT count(*)::int AS n FROM project_contributors WHERE project_id = $1', [p.id])).n).toBe(1);
  });
});

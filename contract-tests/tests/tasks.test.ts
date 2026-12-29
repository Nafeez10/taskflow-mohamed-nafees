import { describe, expect, it } from 'vitest';
import { expectError, expectInvalid, expectInvalidSome, expectMissing, expectOk, ids, list, MY_TASK, shape, sorted, TASK } from '../src/assert.js';
import { count, q } from '../src/db.js';
import { del, get, patch, post, type Json, type Reply } from '../src/http.js';
import { EDITOR, ORG_ADMIN, VIEWER } from '../src/permissions.js';
import { column, contributor, member, NOBODY, org, project, row, task, user, users, type Project, type User } from '../src/seed.js';

const setup = async (): Promise<{ owner: User; p: Project }> => {
  const owner = await user();
  return { owner, p: await project((await org(owner)).id, owner) };
};
const create = (p: Project, u: User, body: unknown): Promise<Reply> => post(`/projects/${p.id}/tasks`, { token: u.token, body });
const update = (id: string, u: User, body: unknown): Promise<Reply> => patch(`/tasks/${id}`, { token: u.token, body });

describe('creating tasks', () => {
  it('fills in defaults', async () => {
    const { owner, p } = await setup();
    const body = expectOk(await create(p, owner, { title: ' Write ' }), 201, TASK);
    expect(body).toMatchObject({
      title: 'Write', description: null, status: 'todo', status_name: 'To Do', column_id: 'todo', priority: 'medium',
      project_id: p.id, assignee_ids: [], due_date: null,
    });
    expect(expectOk(await get(`/projects/${p.id}/tasks`, { token: owner.token }), 200).tasks).toEqual([body]);
  });

  it('stores every field, and assigns each person once', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, VIEWER);
    const c = await column(p.id, { name: 'Review' });
    const body = expectOk(await create(p, owner, {
      title: 't'.repeat(200), description: ` ${'d'.repeat(1000)} `, priority: 'high', due_date: '2027-02-28',
      column_id: c.slug, assignee_ids: [u.id, owner.id, u.id],
    }), 201, TASK);
    expect(body).toMatchObject({
      description: 'd'.repeat(1000), priority: 'high', due_date: '2027-02-28', status: c.slug, status_name: 'Review', column_id: c.slug,
    });
    expect(sorted(body.assignee_ids)).toEqual(sorted([u.id, owner.id]));
    expect((await row('tasks', body.id)).due_date).toBe('2027-02-28');
  });

  it('appends to the end of the column', async () => {
    const { owner, p } = await setup();
    await task(p.columns.done, { position: 6 });
    const position = async (status: string): Promise<number> =>
      (await row('tasks', expectOk(await create(p, owner, { title: 'x', status }), 201).id)).position;
    expect([await position('done'), await position('done'), await position('todo')]).toEqual([7, 8, 0]);
  });

  it('column_id beats status, and an unknown column is reported as column_id', async () => {
    const { owner, p } = await setup();
    const foreign = await column((await project(p.orgId, owner)).id);
    expect(expectOk(await create(p, owner, { title: 'x', status: 'done' }), 201).status).toBe('done');
    expect(expectOk(await create(p, owner, { title: 'x', status: 'nope', column_id: 'done' }), 201).status).toBe('done');
    for (const body of [{ status: 'nope' }, { column_id: 'nope', status: 'todo' }]) {
      const res = await create(p, owner, { title: 'x', ...body });
      expectInvalid(res, 'column_id');
      expect(res.body.fields.column_id).toBe('Column "nope" does not exist');
    }
    // Neither another project's column nor a row key is a column of this project.
    for (const id of [foreign.slug, p.columns.todo]) expectInvalid(await create(p, owner, { title: 'x', column_id: id }), 'column_id');
  });

  it('only accepts assignees who own or contribute to the project', async () => {
    const [orgOwner, projectOwner, c, m] = (await users(4)) as [User, User, User, User];
    const o = await org(orgOwner);
    await member(o.id, m, ORG_ADMIN);
    const p = await project(o.id, projectOwner);
    await contributor(p, c, []);
    expectOk(await create(p, orgOwner, { title: 'x', assignee_ids: [orgOwner.id, projectOwner.id, c.id] }), 201);
    for (const id of [m.id, NOBODY]) {
      const res = await create(p, orgOwner, { title: 'x', assignee_ids: [c.id, id], column_id: 'nope' });
      expectInvalid(res, 'assignee_ids');
      expect(res.body.fields.assignee_ids).toBe(`User ${id} is not a member of this project`);
    }
    expect(await count('tasks WHERE column_id = $1', [p.columns.todo])).toBe(1);
  });

  it.each<[object, ...string[]]>([
    [{ title: undefined }, 'title'], [{ title: '  ' }, 'title'], [{ title: 't'.repeat(201) }, 'title'],
    [{ title: 5 }, 'title'], [{ title: 1.5 }, 'title'], [{ title: false }, 'title'], [{ title: null }, 'title'],
    [{ description: null }, 'description'], [{ description: 'd'.repeat(1001) }, 'description'], [{ description: 5 }, 'description'],
    [{ priority: 'urgent' }, 'priority'], [{ priority: 'HIGH' }, 'priority'], [{ priority: 1 }, 'priority'],
    [{ priority: null }, 'priority'], [{ priority: '' }, 'priority'],
    [{ assignee_ids: NOBODY }, 'assignee_ids'], [{ assignee_ids: null }, 'assignee_ids'],
    [{ column_id: '' }, 'column_id'], [{ column_id: null }, 'column_id'], [{ column_id: 'c'.repeat(65) }, 'column_id'], [{ column_id: 1 }, 'column_id'],
    [{ status: ' ' }, 'status'], [{ status: null }, 'status'], [{ status: 's'.repeat(65) }, 'status'],
    [{ due_date: 'soon' }, 'due_date'], [{ due_date: '2026-13-01' }, 'due_date'], [{ due_date: 20261229 }, 'due_date'], [{ due_date: true }, 'due_date'],
    [{ assignee_ids: [NOBODY, 'x'] }, 'assignee_ids.1'], [{ assignee_ids: [7] }, 'assignee_ids.0'],
  ])('rejects %j before looking at permissions', async (change, ...fields) => {
    const { p } = await setup();
    expectInvalid(await create(p, await user(), { title: 'x', ...change }), ...fields);
  });
});

describe('creating a task with several problems', () => {
  it.each<[object, ...string[]]>([
    [{ assignee_ids: [NOBODY, 'x', '1-1-1-1-1', 7] }, 'assignee_ids.1', 'assignee_ids.2', 'assignee_ids.3'],
    [{ title: '', priority: 'x', due_date: 'x' }, 'title', 'priority', 'due_date'],
  ])('rejects %j', async (change, ...fields) => {
    const { p } = await setup();
    expectInvalidSome(await create(p, await user(), { title: 'x', ...change }), ...fields);
  });
  it('reports all of them when none is a wrong type', async () => {
    const { p } = await setup();
    const body = { title: '', description: 'd'.repeat(1001), due_date: 'soon' };
    expectInvalid(await create(p, await user(), body), 'title', 'description', 'due_date');
  });
});

describe('due dates', () => {
  it.each([
    ['2026-12-29', '2026-12-29'],
    [' 2026-12-29 ', '2026-12-29'],
    ['2028-02-29', '2028-02-29'],
    ['2026-12-29T10:00:00Z', '2026-12-29'],
    ['2026-12-29T23:59:59.999Z', '2026-12-29'],
    ['2026-12-29T23:30:00-05:00', '2026-12-30'],
    ['2026-12-29T00:30:00+05:30', '2026-12-28'],
    ['2026-12-29T23:30:00', '2026-12-29'],
    ['', null], ['   ', null], [null, null],
  ])('%j is stored as the UTC date %j', async (sent, stored) => {
    const { owner, p } = await setup();
    const created = expectOk(await create(p, owner, { title: 'x', due_date: sent }), 201, TASK);
    expect(created.due_date).toBe(stored);
    expect((await row('tasks', created.id)).due_date).toBe(stored);
    const id = await task(p.columns.todo, { due: '2020-01-01' });
    expect(expectOk(await update(id, owner, { due_date: sent }), 200, TASK).due_date).toBe(stored);
  });

  it('formats only JavaScript understands', async () => {
    const { owner, p } = await setup();
    // Accepted difference: Node takes anything Date.parse does, Java only real ISO dates.
    // February 30 becomes March 2 in Node.
    for (const due_date of ['2026-02-30', '12/29/2026', 'Dec 29, 2026', '2026']) {
      expect([201, 400]).toContain((await create(p, owner, { title: 'x', due_date })).status);
    }
  });
});

describe('listing project tasks', () => {
  it('orders by position, then age, and filters', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, VIEWER);
    const c = await task(p.columns.todo, { position: 2, createdAge: 900, assignees: [u] });
    const b = await task(p.columns.done, { position: 1, createdAge: 100, assignees: [u, owner] });
    const a = await task(p.columns.todo, { position: 1, createdAge: 500 });
    await task((await project(p.orgId, owner)).columns.todo, { assignees: [u] });
    const see = async (query = ''): Promise<string[]> =>
      ids(expectOk(await get(`/projects/${p.id}/tasks${query}`, { token: u.token }), 200, shape({ tasks: list(TASK) })).tasks);
    expect(await see()).toEqual([a, b, c]);
    expect(await see('?status=todo')).toEqual([a, c]);
    expect(await see('?status=%20todo%20')).toEqual([a, c]);
    expect(await see('?status=nope')).toEqual([]);
    expect(await see(`?assignee=${u.id}`)).toEqual([b, c]);
    expect(await see(`?assignee=${u.id}&status=done&other=1`)).toEqual([b]);
    expect(await see(`?assignee=${NOBODY}`)).toEqual([]);
  });

  it('rejects bad filters before looking at permissions', async () => {
    const { p } = await setup();
    const outsider = await user();
    for (const [query, ...fields] of [
      ['?status=', 'status'], ['?status=%20', 'status'], [`?status=${'s'.repeat(65)}`, 'status'],
      ['?assignee=', 'assignee'], ['?assignee=me', 'assignee'], ['?assignee=1-1-1-1-1', 'assignee'],
    ] as [string, ...string[]][]) {
      expectInvalid(await get(`/projects/${p.id}/tasks${query}`, { token: outsider.token }), ...fields);
    }
    expectInvalidSome(await get(`/projects/${p.id}/tasks?status=&assignee=x`, { token: outsider.token }), 'status', 'assignee');
  });
});

describe('updating tasks', () => {
  const seeded = async (): Promise<{ owner: User; p: Project; u: User; id: string; before: Json }> => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, EDITOR);
    const id = await task(p.columns.todo, { title: 'Old', description: 'Text', due: '2026-01-01', position: 5, assignees: [owner] });
    return { owner, p, u, id, before: await row('tasks', id) };
  };

  it('changes only what is present', async () => {
    const { owner, u, id, before } = await seeded();
    const first = expectOk(await update(id, u, { title: ' New ', priority: 'high' }), 200, TASK);
    expect(first).toMatchObject({
      id, title: 'New', priority: 'high', description: 'Text', due_date: '2026-01-01', status: 'todo', assignee_ids: [owner.id],
      created_at: before.created_at.toISOString(),
    });
    expect(Date.parse(first.updated_at)).toBeGreaterThan(before.updated_at.getTime());
    expect(expectOk(await update(id, u, { description: '' }), 200).description).toBeNull();
    expect(expectOk(await update(id, u, { description: ' More ' }), 200).description).toBe('More');
    expect(expectOk(await update(id, u, { description: null, due_date: null }), 200, TASK)).toMatchObject({ title: 'New', description: null, due_date: null });
  });

  it('an empty change succeeds and touches nothing', async () => {
    const { u, id, before } = await seeded();
    for (const body of [{}, { unknown: 1 }]) expectOk(await update(id, u, body), 200, TASK);
    expect(await row('tasks', id)).toEqual(before);
    expectInvalid(await patch(`/tasks/${id}`, { token: u.token }), 'root');
  });

  it('reassigning replaces the set and does not count as an update', async () => {
    const { owner, u, id, before } = await seeded();
    const assign = async (assignee_ids: string[]): Promise<string[]> =>
      sorted(expectOk(await update(id, u, { assignee_ids }), 200, TASK).assignee_ids);
    expect(await assign([u.id, u.id])).toEqual([u.id]);
    expect(await assign([owner.id, u.id])).toEqual(sorted([owner.id, u.id]));
    expect(await assign([])).toEqual([]);
    expect(await row('tasks', id)).toEqual(before);
    const res = await update(id, u, { assignee_ids: [NOBODY], title: 'Lost' });
    expectInvalid(res, 'assignee_ids');
    expect((await row('tasks', id)).title).toBe('Old');
  });

  it('moving keeps the position', async () => {
    const { p, u, id, before } = await seeded();
    const moved = expectOk(await update(id, u, { status: 'in_progress' }), 200, TASK);
    expect(moved).toMatchObject({ status: 'in_progress', status_name: 'In Progress', column_id: 'in_progress' });
    const after = await row('tasks', id);
    expect(after).toMatchObject({ position: 5, column_id: p.columns.in_progress });
    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
    expect(expectOk(await update(id, u, { status: 'nope', column_id: 'done' }), 200).status).toBe('done');
    const res = await update(id, u, { status: 'nope', title: 'Lost' });
    expectInvalid(res, 'column_id');
    expect((await row('tasks', id)).title).toBe('Old');
  });

  it.each<[object, ...string[]]>([
    [{ title: '' }, 'title'], [{ title: null }, 'title'], [{ title: 5 }, 'title'], [{ priority: null }, 'priority'], [{ priority: 'Low' }, 'priority'],
    [{ status: '' }, 'status'], [{ status: null }, 'status'], [{ column_id: null }, 'column_id'], [{ assignee_ids: null }, 'assignee_ids'],
    [{ assignee_ids: ['x'] }, 'assignee_ids.0'], [{ due_date: 'soon' }, 'due_date'], [{ due_date: 1 }, 'due_date'], [{ description: 1 }, 'description'],
  ])('rejects %j before looking the task up', async (body, ...fields) => {
    expectInvalid(await update(NOBODY, await user(), body), ...fields);
  });

  it('checks permissions before assignees and columns', async () => {
    const { p, id } = await seeded();
    const [viewer, editor] = [await user(), await user()];
    await contributor(p, viewer, VIEWER);
    await contributor(p, editor, ['PROJECT_VIEW', 'TASK_EDIT']);
    expectMissing(await update(id, viewer, { status: 'nope' }), 'TASK_EDIT');
    expectMissing(await update(id, viewer, { assignee_ids: [NOBODY] }), 'TASK_ASSIGN');
    expectMissing(await update(id, editor, { title: 'x', assignee_ids: [NOBODY] }), 'TASK_ASSIGN');
    expectError(await update(id, await user(), {}), 403, 'forbidden', { message: 'You do not have access to this project' });
  });
});

describe('deleting tasks', () => {
  it('removes the task and its assignments', async () => {
    const { owner, p } = await setup();
    const id = await task(p.columns.todo, { assignees: [owner] });
    expectOk(await del(`/tasks/${id}`, { token: owner.token }), 204);
    expect(await count('tasks WHERE id = $1', [id])).toBe(0);
    expect(await count('task_assignees WHERE task_id = $1', [id])).toBe(0);
    expectError(await del(`/tasks/${id}`, { token: owner.token }), 404, 'not found', { message: 'Task not found' });
  });
});

describe('GET /tasks/mine', () => {
  it('orders by due date with undated last, then by latest change', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await contributor(p, u, []);
    const seed = (due: string | null, updatedAge: number): Promise<string> => task(p.columns.todo, { due, updatedAge, assignees: [u] });
    const undatedOld = await seed(null, 900);
    const later = await seed('2027-01-02', 10);
    const undatedNew = await seed(null, 100);
    const soonOld = await seed('2027-01-01', 800);
    const soonNew = await seed('2027-01-01', 200);
    await task(p.columns.todo, { assignees: [owner] });
    const body = expectOk(await get('/tasks/mine', { token: u.token }), 200, shape({ tasks: list(MY_TASK) }));
    expect(ids(body.tasks)).toEqual([soonNew, soonOld, later, undatedNew, undatedOld]);
    expect(body.tasks[0]).toMatchObject({ project: { id: p.id, name: p.name }, organization: { id: p.orgId }, assignee_ids: [u.id] });
  });

  it('spans organizations, can be narrowed, and hides projects one has left', async () => {
    const [a, b] = [await setup(), await setup()];
    const u = await user();
    await contributor(a.p, u, VIEWER);
    await contributor(b.p, u, VIEWER);
    const inA = await task(a.p.columns.todo, { assignees: [u] });
    const inB = await task(b.p.columns.todo, { assignees: [u] });
    const mine = async (query = ''): Promise<string[]> => sorted(ids(expectOk(await get(`/tasks/mine${query}`, { token: u.token }), 200).tasks));
    expect(await mine()).toEqual(sorted([inA, inB]));
    expect(await mine(`?organizationId=${a.p.orgId}`)).toEqual([inA]);
    // Still assigned, but only able to view through the organization: not listed.
    await q('DELETE FROM project_contributors WHERE project_id = $1 AND user_id = $2', [a.p.id, u.id]);
    await q(`INSERT INTO organization_member_permissions VALUES ($1, $2, 'ORG_VIEW_ALL_PROJECTS')`, [a.p.orgId, u.id]);
    expect(await mine()).toEqual([inB]);
  });

  it('includes tasks of owners, and is empty for new users', async () => {
    const [orgOwner, projectOwner] = [await user(), await user()];
    const p = await project((await org(orgOwner)).id, projectOwner);
    const id = await task(p.columns.todo, { assignees: [orgOwner, projectOwner] });
    for (const u of [orgOwner, projectOwner]) expect(ids((await get('/tasks/mine', { token: u.token })).body.tasks)).toEqual([id]);
    expect(expectOk(await get('/tasks/mine', { token: (await user()).token }), 200)).toEqual({ tasks: [] });
  });

  it('checks the organization', async () => {
    const { p } = await setup();
    const u = await user();
    const mine = (id: string): Promise<Reply> => get(`/tasks/mine?organizationId=${id}`, { token: u.token });
    expectError(await mine(p.orgId), 403, 'forbidden', { message: 'You do not have access to this organization' });
    expectError(await mine(NOBODY), 404, 'not found', { message: 'Organization not found' });
    expectInvalid(await mine(''), 'organizationId');
    expectInvalid(await mine('x'), 'organizationId');
  });
});

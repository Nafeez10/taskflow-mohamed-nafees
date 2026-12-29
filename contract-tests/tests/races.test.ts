import { describe, expect, it } from 'vitest';
import { expectError, expectOk } from '../src/assert.js';
import { count, holdRows, q } from '../src/db.js';
import { del, patch, post, type Reply } from '../src/http.js';
import { column, contributor, invitation, member, org, orgPermissions, project, projectPermissions, row, task, user, type Project, type User } from '../src/seed.js';

// Races within refresh, password reset, registration and resending live with those endpoints.
// One at a time: blocked requests occupy database connections, and the service may have only a few.

const setup = async (): Promise<{ owner: User; p: Project }> => {
  const owner = await user();
  return { owner, p: await project((await org(owner)).id, owner) };
};

/** Sends both requests in this order while the row is locked, so they meet at the row. */
async function collide(lockSql: string, id: string, first: () => Promise<Reply>, second: () => Promise<Reply>): Promise<[Reply, Reply]> {
  const lock = await holdRows(lockSql, [id]);
  const a = first();
  await lock.waiters(1);
  const b = second();
  await lock.waiters(2);
  await lock.release();
  return Promise.all([a, b]);
}

describe('deleting a column while a task arrives in it', { concurrent: false }, () => {
  const COLUMN = 'SELECT 1 FROM project_columns WHERE id = $1';

  function expectKeptOrRefused(res: Reply, success: number): void {
    expect([success, 400], res.text).toContain(res.status);
    if (res.status === 400) expect(res.body.error).toBe('validation failed');
  }

  it.each(['delete first', 'create first'])('never loses a created task: %s', async (order) => {
    const { owner, p } = await setup();
    const c = await column(p.id);
    const existing = await task(c.id);
    const remove = (): Promise<Reply> => del(`/projects/${p.id}/columns/${c.slug}`, { token: owner.token });
    const create = (): Promise<Reply> => post(`/projects/${p.id}/tasks`, { token: owner.token, body: { title: 'Late', column_id: c.slug } });
    const [removed, created] = order === 'delete first'
      ? await collide(COLUMN, c.id, remove, create)
      : (await collide(COLUMN, c.id, create, remove)).reverse() as [Reply, Reply];
    expectOk(removed, 204);
    expectKeptOrRefused(created, 201);
    expect(await count('project_columns WHERE id = $1', [c.id])).toBe(0);
    expect((await row('tasks', existing)).column_id).toBe(p.columns.todo);
    expect(await count('tasks WHERE column_id = $1', [p.columns.todo])).toBe(created.status === 201 ? 2 : 1);
  });

  it('never loses a task under load', async () => {
    const { owner, p } = await setup();
    const c = await column(p.id);
    const creates = Array.from({ length: 8 }, (_, i) =>
      post(`/projects/${p.id}/tasks`, { token: owner.token, body: { title: `T${i}`, column_id: c.slug } }));
    const removed = await del(`/projects/${p.id}/columns/${c.slug}`, { token: owner.token });
    const replies = await Promise.all(creates);
    expectOk(removed, 204);
    for (const res of replies) expectKeptOrRefused(res, 201);
    const created = replies.filter((r) => r.status === 201).map((r) => r.body.id as string);
    expect(await count('tasks WHERE id = ANY($1) AND column_id = $2', [created, p.columns.todo])).toBe(created.length);
    expect(await count('tasks WHERE column_id = $1', [p.columns.todo])).toBe(created.length);
  });

  it('never loses a task that is being moved into it', async () => {
    const { owner, p } = await setup();
    const c = await column(p.id);
    const id = await task(p.columns.done);
    const [removed, moved] = await collide(COLUMN, c.id,
      () => del(`/projects/${p.id}/columns/${c.slug}`, { token: owner.token }),
      () => patch(`/tasks/${id}`, { token: owner.token, body: { status: c.slug } }));
    expectOk(removed, 204);
    expectKeptOrRefused(moved, 200);
    expect((await row('tasks', id)).column_id).toBe(moved.status === 200 ? p.columns.todo : p.columns.done);
  });
});

describe('closing one invitation twice', { concurrent: false }, () => {
  const INVITATION = 'SELECT 1 FROM project_invitations WHERE id = $1';
  interface Case { owner: User; u: User; p: Project; inv: { id: string } }
  const requests = {
    accept: ({ u, inv }: Case) => post(`/invitations/${inv.id}/accept`, { token: u.token }),
    decline: ({ u, inv }: Case) => post(`/invitations/${inv.id}/decline`, { token: u.token }),
    revoke: ({ owner, p, inv }: Case) => del(`/projects/${p.id}/invitations/${inv.id}`, { token: owner.token }),
  };
  type Kind = keyof typeof requests;

  it.each<[Kind, Kind]>([
    ['accept', 'revoke'], ['revoke', 'accept'], ['accept', 'decline'], ['decline', 'accept'], ['decline', 'revoke'], ['accept', 'accept'],
  ])('%s, then %s', async (first, second) => {
    const { owner, p } = await setup();
    const u = await user();
    const inv = await invitation(p.id, owner, u.email);
    const c: Case = { owner, u, p, inv };
    const replies = await collide(INVITATION, inv.id, () => requests[first](c), () => requests[second](c));
    const kinds = [first, second];
    const accepts = replies.filter((_, i) => kinds[i] === 'accept');
    const wins = accepts.filter((r) => r.status === 200).length;
    const { status, accepted_at } = await row('project_invitations', inv.id);

    // Someone who was told they joined did join, and nobody else did.
    expect(wins).toBeLessThanOrEqual(1);
    if (first === second) expect(wins).toBe(1);
    expect(status).toBe(wins === 1 ? 'ACCEPTED' : 'REVOKED');
    expect(accepted_at !== null).toBe(wins === 1);
    expect((await projectPermissions(p.id, u.id)).length > 0).toBe(wins === 1);
    expect(await count('organization_members WHERE organization_id = $1 AND user_id = $2', [p.orgId, u.id])).toBe(wins);
    for (const res of accepts.filter((r) => r.status !== 200)) {
      expectError(res, 400, wins === 1 ? 'invite_already_accepted' : 'invite_revoked');
    }
    // Revoking or declining an accepted invitation still answers 204 (a known, deferred defect).
    replies.forEach((res, i) => { if (kinds[i] !== 'accept') expectOk(res, 204); });
  });
});

describe('changing the permissions of one member twice at once', { concurrent: false }, () => {
  it('stores one of the two sets, never a mix', async () => {
    const { owner, p } = await setup();
    const u = await user();
    await member(p.orgId, u);
    await contributor(p, u, []);
    const change = (path: string, permissions: string[]) => (): Promise<Reply> =>
      patch(`${path}/members/${u.id}/permissions`, { token: owner.token, body: { permissions } });

    const inProject = `/projects/${p.id}`;
    for (const res of await collide('SELECT 1 FROM project_contributors WHERE project_id = $1', p.id,
      change(inProject, ['PROJECT_VIEW', 'TASK_EDIT']), change(inProject, ['PROJECT_VIEW', 'TASK_DELETE']))) expectOk(res, 200);
    const stored = (await projectPermissions(p.id, u.id)).sort();
    expect([['PROJECT_VIEW', 'TASK_EDIT'], ['PROJECT_VIEW', 'TASK_DELETE'].sort()]).toContainEqual(stored);

    const inOrg = `/organizations/${p.orgId}`;
    for (const res of await collide('SELECT 1 FROM organization_members WHERE organization_id = $1', p.orgId,
      change(inOrg, ['ORG_UPDATE']), change(inOrg, ['ORG_CREATE_PROJECT']))) expectOk(res, 200);
    expect(await orgPermissions(p.orgId, u.id)).toHaveLength(1);
  });
});

describe('inviting the same address twice at once', { concurrent: false }, () => {
  it('creates one invitation', async () => {
    const { owner, p } = await setup();
    const u = await user();
    const replies = await Promise.all(Array.from({ length: 4 }, () =>
      post(`/projects/${p.id}/invitations`, { token: owner.token, body: { email: u.email } })));
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await q('SELECT status FROM project_invitations WHERE project_id = $1', [p.id])).toEqual([{ status: 'PENDING' }]);
  });
});

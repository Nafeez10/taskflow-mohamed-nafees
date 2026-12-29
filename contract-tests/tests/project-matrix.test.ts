import { describe, it } from 'vitest';
import { expectError, expectMissing, expectOk } from '../src/assert.js';
import { call } from '../src/http.js';
import { EDITOR, MAINTAINER, ORG_ADMIN, PROJECT_ALL, VIEWER } from '../src/permissions.js';
import { column, contributor, invitation, member, org, project, task, uid, user } from '../src/seed.js';

type Role =
  | { kind: 'orgOwner' | 'projectOwner' | 'outsider' }
  | { kind: 'contributor'; held: readonly string[] }
  | { kind: 'orgMember'; org: readonly string[] };

const roles: [string, Role][] = [
  ['organization owner', { kind: 'orgOwner' }],
  ['project owner', { kind: 'projectOwner' }],
  ['maintainer', { kind: 'contributor', held: MAINTAINER }],
  ['editor', { kind: 'contributor', held: EDITOR }],
  ['viewer', { kind: 'contributor', held: VIEWER }],
  ['contributor without permissions', { kind: 'contributor', held: [] }],
  ...PROJECT_ALL.map((p): [string, Role] => [`only ${p}`, { kind: 'contributor', held: [p] }]),
  ['organization admin', { kind: 'orgMember', org: ORG_ADMIN }],
  ['organization member', { kind: 'orgMember', org: ['ORG_UPDATE', 'ORG_MANAGE_MEMBERS', 'ORG_CREATE_PROJECT', 'ORG_DELETE'] }],
  ['outsider', { kind: 'outsider' }],
];

interface Action {
  /** Checked in this order; the first one missing is named in the error. */
  needs: string[];
  /** Permissions the request would hand out, which the actor must hold too. */
  grants?: string[];
  ok: number;
  request: [string, string, object?];
}
const actions: Record<string, Action> = {
  read: { needs: ['PROJECT_VIEW'], ok: 200, request: ['GET', '/projects/:p'] },
  update: { needs: ['PROJECT_UPDATE'], ok: 200, request: ['PATCH', '/projects/:p', { name: 'New' }] },
  delete: { needs: ['PROJECT_DELETE'], ok: 204, request: ['DELETE', '/projects/:p'] },
  'add a column': { needs: ['PROJECT_MANAGE_COLUMNS'], ok: 201, request: ['POST', '/projects/:p/columns', { name: 'New' }] },
  'delete a column': { needs: ['PROJECT_MANAGE_COLUMNS'], ok: 204, request: ['DELETE', '/projects/:p/columns/:c'] },
  'list members': { needs: ['PROJECT_VIEW'], ok: 200, request: ['GET', '/projects/:p/members'] },
  'change permissions': {
    needs: ['PROJECT_MANAGE_MEMBERS'], grants: ['PROJECT_VIEW'], ok: 200,
    request: ['PATCH', '/projects/:p/members/:target/permissions', { preset: 'VIEWER' }],
  },
  'remove a contributor': { needs: ['PROJECT_MANAGE_MEMBERS'], ok: 204, request: ['DELETE', '/projects/:p/contributors/:target'] },
  'list tasks': { needs: ['PROJECT_VIEW'], ok: 200, request: ['GET', '/projects/:p/tasks'] },
  'create a task': { needs: ['TASK_CREATE'], ok: 201, request: ['POST', '/projects/:p/tasks', { title: 'New' }] },
  'create an assigned task': {
    needs: ['TASK_CREATE', 'TASK_ASSIGN'], ok: 201, request: ['POST', '/projects/:p/tasks', { title: 'New', assignee_ids: [':target'] }],
  },
  'edit a task': { needs: ['TASK_EDIT'], ok: 200, request: ['PATCH', '/tasks/:t', { title: 'New' }] },
  'move a task': { needs: ['TASK_EDIT'], ok: 200, request: ['PATCH', '/tasks/:t', { status: 'done' }] },
  'patch a task with nothing': { needs: ['PROJECT_VIEW'], ok: 200, request: ['PATCH', '/tasks/:t', {}] },
  'assign a task': { needs: ['PROJECT_VIEW', 'TASK_ASSIGN'], ok: 200, request: ['PATCH', '/tasks/:t', { assignee_ids: [':target'] }] },
  'edit and assign a task': {
    needs: ['TASK_EDIT', 'TASK_ASSIGN'], ok: 200, request: ['PATCH', '/tasks/:t', { priority: 'low', assignee_ids: [] }],
  },
  'delete a task': { needs: ['TASK_DELETE'], ok: 204, request: ['DELETE', '/tasks/:t'] },
  'list invitations': { needs: ['PROJECT_MANAGE_MEMBERS'], ok: 200, request: ['GET', '/projects/:p/invitations'] },
  'invite a viewer': {
    needs: ['PROJECT_MANAGE_MEMBERS'], grants: ['PROJECT_VIEW'], ok: 201,
    request: ['POST', '/projects/:p/invitations', { email: 'new@contract.test', preset: 'VIEWER' }],
  },
  'resend an invitation': { needs: ['PROJECT_MANAGE_MEMBERS'], ok: 200, request: ['POST', '/projects/:p/invitations/:i/resend'] },
  'revoke an invitation': { needs: ['PROJECT_MANAGE_MEMBERS'], ok: 204, request: ['DELETE', '/projects/:p/invitations/:i'] },
};

describe('project role by permission', () => {
  const cells = roles.flatMap(([name, role]) => Object.keys(actions).map((action) => [name, action, role] as const));

  it.each(cells)('%s: %s', async (_, name, role) => {
    const action = actions[name] as Action;
    const [orgOwner, projectOwner, target, someone] = await Promise.all([user(), user(), user(), user()]);
    const o = await org(orgOwner);
    await member(o.id, projectOwner);
    const p = await project(o.id, projectOwner);
    const [c, t, inv] = await Promise.all([
      column(p.id), task(p.columns.todo), invitation(p.id, projectOwner, `${uid()}@contract.test`), contributor(p, target, VIEWER),
    ]);
    if (role.kind === 'contributor') await contributor(p, someone, role.held);
    if (role.kind === 'orgMember') await member(o.id, someone, role.org);

    const actor = role.kind === 'orgOwner' ? orgOwner : role.kind === 'projectOwner' ? projectOwner : someone;
    const values: Record<string, string> = { ':target': target.id, ':p': p.id, ':c': c.slug, ':t': t, ':i': inv.id };
    const insert = (s: string): string => s.replace(/:(target|p|c|t|i)\b/g, (key) => values[key] ?? key);
    const [method, path, body] = action.request;
    const res = await call(method, insert(path), {
      token: actor.token,
      ...(body ? { body: JSON.parse(JSON.stringify(body).replace('":target"', `"${target.id}"`)) } : {}),
    });

    if (role.kind === 'orgOwner' || role.kind === 'projectOwner') {
      expectOk(res, action.ok);
      return;
    }
    const held = role.kind === 'contributor' ? role.held
      : role.kind === 'orgMember' && role.org.includes('ORG_VIEW_ALL_PROJECTS') ? VIEWER : null;
    if (held === null) {
      expectError(res, 403, 'forbidden', { message: 'You do not have access to this project' });
      return;
    }
    const missing = action.needs.find((x) => !held.includes(x));
    if (missing) expectMissing(res, missing);
    else if (action.grants?.some((x) => !held.includes(x))) expectError(res, 403, 'privilege_escalation_denied');
    else expectOk(res, action.ok);
  });
});

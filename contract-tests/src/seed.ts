import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { one, q } from './db.js';
import type { Json } from './http.js';
import { accessToken } from './jwt.js';

export const sha256 = (raw: string): string => createHash('sha256').update(raw, 'utf8').digest('hex');
export const uid = (): string => randomBytes(6).toString('hex');
export const NOBODY = '7d9f1c52-0000-4000-8000-000000000000';

export const PASSWORD = 'Contract-Passw0rd';
/** bcryptjs, cost 12, computed ahead of time so that seeding users costs nothing. */
export const PASSWORD_HASH = '$2b$12$7CVKzPgimrOkA9NCtDQRouRjTc2YSdh0925KofBVLZgBBmSoWIit2';

/** Seconds relative to now. Negative is the past. */
type Offset = number;
const HOUR = 3600;
const DAY = 24 * HOUR;

export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  token: string;
}

export async function user(o: { verified?: boolean; name?: string; username?: string; email?: string; hash?: string } = {}): Promise<User> {
  const id = randomUUID();
  const username = o.username ?? `u${uid()}`;
  const u = { id, name: o.name ?? `Name ${username}`, username, email: o.email ?? `${username}@contract.test` };
  await q(
    `INSERT INTO users (id, name, username, email, password_hash, email_verified_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() - interval '1 hour' END,
             now() - interval '2 hours', now() - interval '1 hour')`,
    [u.id, u.name, u.username, u.email, o.hash ?? PASSWORD_HASH, o.verified ?? true],
  );
  return { ...u, token: await accessToken(u) };
}

export const users = (n: number): Promise<User[]> => Promise.all(Array.from({ length: n }, () => user()));

export interface Org { id: string; name: string; slug: string; ownerId: string }

export async function org(owner: User, o: { name?: string; description?: string | null; age?: number } = {}): Promise<Org> {
  const id = randomUUID();
  const slug = `org-${uid()}`;
  const name = o.name ?? `Org ${slug}`;
  await q(
    `INSERT INTO organizations (id, name, slug, description, owner_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, now() - make_interval(secs => $6), now() - make_interval(secs => $6))`,
    [id, name, slug, o.description ?? null, owner.id, o.age ?? HOUR],
  );
  return { id, name, slug, ownerId: owner.id };
}

export async function member(orgId: string, u: User, permissions: readonly string[] = [], age = HOUR): Promise<void> {
  await q(
    `INSERT INTO organization_members (organization_id, user_id, joined_at)
     VALUES ($1, $2, now() - make_interval(secs => $3))`,
    [orgId, u.id, age],
  );
  if (permissions.length > 0) {
    await q(
      `INSERT INTO organization_member_permissions (organization_id, user_id, permission)
       SELECT $1, $2, unnest($3::text[])::"OrgPermission"`,
      [orgId, u.id, permissions],
    );
  }
}

export interface Project {
  id: string;
  name: string;
  orgId: string;
  ownerId: string;
  /** Column row IDs by slug. The API only ever shows slugs. */
  columns: { todo: string; in_progress: string; done: string };
}

export async function project(orgId: string, owner: User, o: { name?: string; description?: string | null; age?: number } = {}): Promise<Project> {
  const id = randomUUID();
  const name = o.name ?? `Project ${uid()}`;
  await q(
    `INSERT INTO projects (id, organization_id, name, description, owner_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, now() - make_interval(secs => $6), now() - make_interval(secs => $6))`,
    [id, orgId, name, o.description ?? null, owner.id, o.age ?? HOUR],
  );
  const columns = { todo: randomUUID(), in_progress: randomUUID(), done: randomUUID() };
  await q(
    `INSERT INTO project_columns (id, project_id, slug, name, is_default, position) VALUES
     ($1, $4, 'todo', 'To Do', true, 0), ($2, $4, 'in_progress', 'In Progress', true, 1), ($3, $4, 'done', 'Done', true, 2)`,
    [columns.todo, columns.in_progress, columns.done, id],
  );
  return { id, name, orgId, ownerId: owner.id, columns };
}

export async function column(projectId: string, o: { name?: string; position?: number } = {}): Promise<{ id: string; slug: string }> {
  const c = { id: randomUUID(), slug: randomUUID() };
  await q(
    `INSERT INTO project_columns (id, project_id, slug, name, is_default, position) VALUES ($1, $2, $3, $4, false, $5)`,
    [c.id, projectId, c.slug, o.name ?? 'Custom', o.position ?? 3],
  );
  return c;
}

/** Adds a contributor, and the organization membership that goes with it. */
export async function contributor(p: Project, u: User, permissions: readonly string[], age = HOUR): Promise<void> {
  await q(
    `INSERT INTO organization_members (organization_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [p.orgId, u.id],
  );
  await q(
    `INSERT INTO project_contributors (project_id, user_id, joined_at)
     VALUES ($1, $2, now() - make_interval(secs => $3))`,
    [p.id, u.id, age],
  );
  if (permissions.length > 0) {
    await q(
      `INSERT INTO project_contributor_permissions (project_id, user_id, permission)
       SELECT $1, $2, unnest($3::text[])::"ProjectPermission"`,
      [p.id, u.id, permissions],
    );
  }
}

export interface TaskSeed {
  title?: string;
  description?: string | null;
  position?: number;
  due?: string | null;
  assignees?: User[];
  createdAge?: number;
  updatedAge?: number;
}

export async function task(columnId: string, o: TaskSeed = {}): Promise<string> {
  const id = randomUUID();
  await q(
    `INSERT INTO tasks (id, column_id, title, description, due_date, position, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() - make_interval(secs => $7), now() - make_interval(secs => $8))`,
    [id, columnId, o.title ?? `Task ${uid()}`, o.description ?? null, o.due ?? null, o.position ?? 0,
      o.createdAge ?? HOUR, o.updatedAge ?? HOUR],
  );
  for (const a of o.assignees ?? []) {
    await q('INSERT INTO task_assignees (task_id, user_id) VALUES ($1, $2)', [id, a.id]);
  }
  return id;
}

export type InviteStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export async function invitation(
  projectId: string,
  inviter: User,
  email: string,
  o: { preset?: string; status?: InviteStatus; expiresIn?: Offset; age?: number } = {},
): Promise<{ id: string; raw: string }> {
  const inv = { id: randomUUID(), raw: randomBytes(32).toString('hex') };
  await q(
    `INSERT INTO project_invitations
       (id, project_id, invited_by_id, invitee_email, token_hash, initial_preset, status, expires_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::"ProjectRolePreset", $7::"InvitationStatus",
             now() + make_interval(secs => $8), now() - make_interval(secs => $9), now() - make_interval(secs => $9))`,
    [inv.id, projectId, inviter.id, email, sha256(inv.raw), o.preset ?? 'EDITOR', o.status ?? 'PENDING',
      o.expiresIn ?? DAY, o.age ?? HOUR],
  );
  return inv;
}

export interface TokenSeed { expiresIn?: Offset; used?: boolean; revoked?: boolean; age?: number }

async function oneTimeToken(table: string, userId: string, o: TokenSeed): Promise<{ id: string; raw: string }> {
  const t = { id: randomUUID(), raw: randomBytes(32).toString('hex') };
  await q(
    `INSERT INTO ${table} (id, user_id, token_hash, expires_at, used_at, revoked_at, created_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4),
             CASE WHEN $5 THEN now() END, CASE WHEN $6 THEN now() END, now() - make_interval(secs => $7))`,
    [t.id, userId, sha256(t.raw), o.expiresIn ?? 600, o.used ?? false, o.revoked ?? false, o.age ?? 300],
  );
  return t;
}
export const verificationToken = (userId: string, o: TokenSeed = {}): Promise<{ id: string; raw: string }> =>
  oneTimeToken('email_verification_tokens', userId, o);
export const resetToken = (userId: string, o: TokenSeed = {}): Promise<{ id: string; raw: string }> =>
  oneTimeToken('password_reset_tokens', userId, o);

export interface Session { familyId: string; tokenId: string; raw: string }

export async function session(userId: string, o: { expiresIn?: Offset } = {}): Promise<Session> {
  const s = { familyId: randomUUID(), tokenId: randomUUID(), raw: randomBytes(48).toString('hex') };
  await q('INSERT INTO refresh_token_families (id, user_id) VALUES ($1, $2)', [s.familyId, userId]);
  await q(
    `INSERT INTO refresh_tokens (id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [s.tokenId, s.familyId, sha256(s.raw), o.expiresIn ?? DAY],
  );
  return s;
}

export const familyRevoked = async (familyId: string): Promise<boolean> =>
  (await one('SELECT revoked_at FROM refresh_token_families WHERE id = $1', [familyId])).revoked_at !== null;

export const row = (table: string, id: string): Promise<Json> => one(`SELECT * FROM ${table} WHERE id = $1`, [id]);

export async function projectPermissions(projectId: string, userId: string): Promise<string[]> {
  const rows = await q(
    'SELECT permission FROM project_contributor_permissions WHERE project_id = $1 AND user_id = $2',
    [projectId, userId],
  );
  return rows.map((r) => r.permission as string).sort();
}

export async function orgPermissions(orgId: string, userId: string): Promise<string[]> {
  const rows = await q(
    'SELECT permission FROM organization_member_permissions WHERE organization_id = $1 AND user_id = $2',
    [orgId, userId],
  );
  return rows.map((r) => r.permission as string).sort();
}

import { NOBODY } from './seed.js';

export interface Endpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** `:org`, `:project`, `:user`, `:column`, `:invitation` and `:task` are placeholders. */
  path: string;
  /** public: no token. signedIn: any account. verified: needs a verified email. */
  auth: 'public' | 'signedIn' | 'verified';
  /** A body that passes validation. */
  body?: object;
  /** What a well-formed but unknown resource answers. */
  notFound?: string;
}

const token = 'x'.repeat(64);

export const ENDPOINTS: Endpoint[] = [
  { method: 'GET', path: '/health', auth: 'public' },

  { method: 'POST', path: '/auth/register', auth: 'public' },
  { method: 'POST', path: '/auth/login', auth: 'public' },
  { method: 'POST', path: '/auth/refresh', auth: 'public' },
  { method: 'POST', path: '/auth/logout', auth: 'public' },
  { method: 'GET', path: '/auth/me', auth: 'signedIn' },
  { method: 'POST', path: '/auth/verify-email', auth: 'public' },
  { method: 'GET', path: '/auth/verification-status', auth: 'signedIn' },
  { method: 'POST', path: '/auth/resend-verification', auth: 'signedIn' },
  { method: 'POST', path: '/auth/forgot-password', auth: 'public' },
  { method: 'POST', path: '/auth/reset-password/verify', auth: 'public' },
  { method: 'POST', path: '/auth/reset-password', auth: 'public' },

  { method: 'GET', path: '/organizations', auth: 'verified' },
  { method: 'POST', path: '/organizations', auth: 'verified', body: { name: 'x' } },
  { method: 'GET', path: '/organizations/:org', auth: 'verified', notFound: 'Organization not found' },
  { method: 'PATCH', path: '/organizations/:org', auth: 'verified', body: { name: 'x' }, notFound: 'Organization not found' },
  { method: 'DELETE', path: '/organizations/:org', auth: 'verified', notFound: 'Organization not found' },
  { method: 'GET', path: '/organizations/:org/members', auth: 'verified', notFound: 'Organization not found' },
  { method: 'GET', path: '/organizations/:org/members/search', auth: 'verified', notFound: 'Organization not found' },
  { method: 'PATCH', path: '/organizations/:org/members/:user/permissions', auth: 'verified', body: { preset: 'MEMBER' }, notFound: 'Organization not found' },
  { method: 'DELETE', path: '/organizations/:org/members/:user', auth: 'verified', notFound: 'Organization not found' },
  { method: 'GET', path: '/organizations/:org/projects', auth: 'verified', notFound: 'Organization not found' },
  { method: 'POST', path: '/organizations/:org/projects', auth: 'verified', body: { name: 'x' }, notFound: 'Organization not found' },

  { method: 'GET', path: '/projects/:project', auth: 'verified', notFound: 'Project not found' },
  { method: 'PATCH', path: '/projects/:project', auth: 'verified', body: { name: 'x' }, notFound: 'Project not found' },
  { method: 'DELETE', path: '/projects/:project', auth: 'verified', notFound: 'Project not found' },
  { method: 'POST', path: '/projects/:project/columns', auth: 'verified', body: { name: 'x' }, notFound: 'Project not found' },
  { method: 'DELETE', path: '/projects/:project/columns/:column', auth: 'verified', notFound: 'Project not found' },
  { method: 'GET', path: '/projects/:project/members', auth: 'verified', notFound: 'Project not found' },
  { method: 'PATCH', path: '/projects/:project/members/:user/permissions', auth: 'verified', body: { preset: 'VIEWER' }, notFound: 'Project not found' },
  { method: 'DELETE', path: '/projects/:project/contributors/:user', auth: 'verified', notFound: 'Project not found' },
  { method: 'GET', path: '/projects/:project/tasks', auth: 'verified', notFound: 'Project not found' },
  { method: 'POST', path: '/projects/:project/tasks', auth: 'verified', body: { title: 'x' }, notFound: 'Project not found' },
  { method: 'GET', path: '/projects/:project/invitations', auth: 'verified', notFound: 'Project not found' },
  { method: 'POST', path: '/projects/:project/invitations', auth: 'verified', body: { email: 'x@contract.test' }, notFound: 'Project not found' },
  { method: 'POST', path: '/projects/:project/invitations/:invitation/resend', auth: 'verified', notFound: 'Project not found' },
  { method: 'DELETE', path: '/projects/:project/invitations/:invitation', auth: 'verified', notFound: 'Project not found' },

  { method: 'GET', path: '/invitations/verify', auth: 'public' },
  { method: 'GET', path: '/invitations/mine', auth: 'verified' },
  { method: 'POST', path: '/invitations/accept', auth: 'verified', body: { token }, notFound: 'Invitation not found' },
  { method: 'POST', path: '/invitations/:invitation/accept', auth: 'verified', notFound: 'Invitation not found' },
  { method: 'POST', path: '/invitations/:invitation/decline', auth: 'verified', notFound: 'Invitation not found' },

  { method: 'GET', path: '/tasks/mine', auth: 'verified' },
  { method: 'PATCH', path: '/tasks/:task', auth: 'verified', body: {}, notFound: 'Task not found' },
  { method: 'DELETE', path: '/tasks/:task', auth: 'verified', notFound: 'Task not found' },
];

/** Name each placeholder has in `fields` when its value is malformed. */
export function paramKey(placeholder: string, path: string): string {
  if (placeholder === ':org') return 'orgId';
  if (placeholder === ':user') return 'userId';
  if (placeholder === ':invitation') return 'invitationId';
  if (placeholder === ':project' || placeholder === ':task') return 'id';
  throw new Error(`No UUID parameter ${placeholder} in ${path}`);
}

export const PLACEHOLDER = /:[a-z]+/g;
export const fill = (path: string, value: string = NOBODY): string => path.replace(PLACEHOLDER, value);

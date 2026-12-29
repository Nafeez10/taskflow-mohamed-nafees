// Written out by hand, not imported from the backend, so a change there is noticed here.
export const ORG_ALL = [
  'ORG_UPDATE', 'ORG_DELETE', 'ORG_CREATE_PROJECT', 'ORG_MANAGE_MEMBERS', 'ORG_VIEW_ALL_PROJECTS',
] as const;
export const ORG_ADMIN = [
  'ORG_UPDATE', 'ORG_CREATE_PROJECT', 'ORG_MANAGE_MEMBERS', 'ORG_VIEW_ALL_PROJECTS',
] as const;

export const PROJECT_ALL = [
  'PROJECT_VIEW', 'PROJECT_UPDATE', 'PROJECT_DELETE', 'PROJECT_MANAGE_COLUMNS', 'PROJECT_MANAGE_MEMBERS',
  'TASK_CREATE', 'TASK_EDIT', 'TASK_ASSIGN', 'TASK_DELETE',
] as const;
export const MAINTAINER = PROJECT_ALL.filter((p) => p !== 'PROJECT_DELETE');
export const EDITOR = ['PROJECT_VIEW', 'TASK_CREATE', 'TASK_EDIT', 'TASK_ASSIGN', 'TASK_DELETE'] as const;
export const VIEWER = ['PROJECT_VIEW'] as const;

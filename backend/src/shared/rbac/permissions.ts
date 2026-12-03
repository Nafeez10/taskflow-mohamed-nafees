import type { OrgPermission, ProjectPermission, ProjectRolePreset } from '@prisma/client';

export type { OrgPermission, ProjectPermission, ProjectRolePreset };

export type OrgRoleLabel = 'owner' | 'admin' | 'member' | 'custom';
export type ProjectRoleLabel = 'owner' | 'maintainer' | 'editor' | 'viewer' | 'custom';
export type OrgRolePreset = 'ADMIN' | 'MEMBER';

export const ALL_ORG_PERMISSIONS: readonly OrgPermission[] = [
  'ORG_UPDATE',
  'ORG_DELETE',
  'ORG_CREATE_PROJECT',
  'ORG_MANAGE_MEMBERS',
  'ORG_VIEW_ALL_PROJECTS',
] as const;

export const DELEGATABLE_ORG_PERMISSIONS: readonly OrgPermission[] = [
  'ORG_UPDATE',
  'ORG_CREATE_PROJECT',
  'ORG_MANAGE_MEMBERS',
  'ORG_VIEW_ALL_PROJECTS',
] as const;

export const ORG_PRESET_PERMISSIONS: Record<OrgRolePreset, readonly OrgPermission[]> = {
  ADMIN: ['ORG_UPDATE', 'ORG_CREATE_PROJECT', 'ORG_MANAGE_MEMBERS', 'ORG_VIEW_ALL_PROJECTS'],
  MEMBER: [],
};

export const ALL_PROJECT_PERMISSIONS: readonly ProjectPermission[] = [
  'PROJECT_VIEW',
  'PROJECT_UPDATE',
  'PROJECT_DELETE',
  'PROJECT_MANAGE_COLUMNS',
  'PROJECT_MANAGE_MEMBERS',
  'TASK_CREATE',
  'TASK_EDIT',
  'TASK_ASSIGN',
  'TASK_DELETE',
] as const;

export const DELEGATABLE_PROJECT_PERMISSIONS: readonly ProjectPermission[] = [
  'PROJECT_VIEW',
  'PROJECT_UPDATE',
  'PROJECT_MANAGE_COLUMNS',
  'PROJECT_MANAGE_MEMBERS',
  'TASK_CREATE',
  'TASK_EDIT',
  'TASK_ASSIGN',
  'TASK_DELETE',
] as const;

export const PROJECT_PRESET_PERMISSIONS: Record<ProjectRolePreset, readonly ProjectPermission[]> = {
  MAINTAINER: [
    'PROJECT_VIEW',
    'PROJECT_UPDATE',
    'PROJECT_MANAGE_COLUMNS',
    'PROJECT_MANAGE_MEMBERS',
    'TASK_CREATE',
    'TASK_EDIT',
    'TASK_ASSIGN',
    'TASK_DELETE',
  ],
  EDITOR: ['PROJECT_VIEW', 'TASK_CREATE', 'TASK_EDIT', 'TASK_ASSIGN', 'TASK_DELETE'],
  VIEWER: ['PROJECT_VIEW'],
};

function setsMatch<T extends string>(a: ReadonlySet<T>, b: readonly T[]): boolean {
  if (a.size !== b.length) return false;
  return b.every((item) => a.has(item));
}

export function resolveOrgRoleLabel(
  isOwner: boolean,
  permissions: readonly OrgPermission[],
): OrgRoleLabel {
  if (isOwner) return 'owner';
  const permSet = new Set(permissions);
  if (setsMatch(permSet, ORG_PRESET_PERMISSIONS.ADMIN)) return 'admin';
  if (setsMatch(permSet, ORG_PRESET_PERMISSIONS.MEMBER)) return 'member';
  return 'custom';
}

export function resolveProjectRoleLabel(
  isOwner: boolean,
  permissions: readonly ProjectPermission[],
): ProjectRoleLabel {
  if (isOwner) return 'owner';
  const permSet = new Set(permissions);
  if (setsMatch(permSet, PROJECT_PRESET_PERMISSIONS.MAINTAINER)) return 'maintainer';
  if (setsMatch(permSet, PROJECT_PRESET_PERMISSIONS.EDITOR)) return 'editor';
  if (setsMatch(permSet, PROJECT_PRESET_PERMISSIONS.VIEWER)) return 'viewer';
  return 'custom';
}

export function normalizeProjectPermissions(
  permissions: readonly ProjectPermission[],
): ProjectPermission[] {
  const unique = new Set<ProjectPermission>(permissions);
  unique.add('PROJECT_VIEW');
  return Array.from(unique);
}


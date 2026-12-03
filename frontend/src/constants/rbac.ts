import type {
  OrgPermission,
  OrgRolePreset,
  ProjectPermission,
  ProjectRolePreset,
} from '@/types';

export const ORG_PERMISSION_META: {
  key: OrgPermission;
  label: string;
  description: string;
}[] = [
  {
    key: 'ORG_CREATE_PROJECT',
    label: 'Create Projects',
    description: 'Can create new projects inside this organization',
  },
  {
    key: 'ORG_UPDATE',
    label: 'Edit Organization',
    description: 'Can rename the organization and update its description',
  },
  {
    key: 'ORG_MANAGE_MEMBERS',
    label: 'Manage Members & RBAC',
    description: 'Can edit member permissions and remove organization members',
  },
  {
    key: 'ORG_VIEW_ALL_PROJECTS',
    label: 'View All Org Projects',
    description: 'Can view all projects in this organization even if not directly invited',
  },
];

export const ORG_PRESET_PERMISSIONS: Record<OrgRolePreset, OrgPermission[]> = {
  ADMIN: ['ORG_UPDATE', 'ORG_CREATE_PROJECT', 'ORG_MANAGE_MEMBERS', 'ORG_VIEW_ALL_PROJECTS'],
  MEMBER: [],
};

export const PROJECT_PERMISSION_META: {
  key: ProjectPermission;
  group: 'tasks' | 'admin';
  label: string;
  description: string;
  locked?: boolean;
}[] = [
  {
    key: 'PROJECT_VIEW',
    group: 'tasks',
    label: 'View Project Board',
    description: 'Baseline access to view columns and tasks',
    locked: true,
  },
  {
    key: 'TASK_CREATE',
    group: 'tasks',
    label: 'Create Tasks',
    description: 'Can create new tasks on the board',
  },
  {
    key: 'TASK_EDIT',
    group: 'tasks',
    label: 'Edit & Move Tasks',
    description: 'Can edit task fields and drag tasks between columns',
  },
  {
    key: 'TASK_ASSIGN',
    group: 'tasks',
    label: 'Assign Tasks',
    description: 'Can assign or unassign project members on tasks',
  },
  {
    key: 'TASK_DELETE',
    group: 'tasks',
    label: 'Delete Tasks',
    description: 'Can permanently delete tasks',
  },
  {
    key: 'PROJECT_MANAGE_COLUMNS',
    group: 'admin',
    label: 'Manage Columns',
    description: 'Can add and delete custom Kanban columns',
  },
  {
    key: 'PROJECT_MANAGE_MEMBERS',
    group: 'admin',
    label: 'Manage Contributors & RBAC',
    description: 'Can invite, revoke, remove, and update permissions of contributors',
  },
  {
    key: 'PROJECT_UPDATE',
    group: 'admin',
    label: 'Edit Project Settings',
    description: 'Can update project name and description',
  },
];

export const PROJECT_PRESET_PERMISSIONS: Record<ProjectRolePreset, ProjectPermission[]> = {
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

export const hasPermission = <T extends string>(
  permissions: readonly T[] | undefined,
  required: T,
): boolean => (permissions ? permissions.includes(required) : false);


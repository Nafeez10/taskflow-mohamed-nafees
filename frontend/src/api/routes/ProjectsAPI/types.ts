import type { ProjectPermission, ProjectRoleLabel, ProjectRolePreset, User } from '@/types';

export interface CreateProjectPayload {
  name: string;
  description?: string;
}

export interface UpdateProjectPayload {
  name?: string;
  description?: string | null;
}

export interface AddColumnPayload {
  name: string;
}

export interface UpdateProjectMemberPermissionsPayload {
  preset?: ProjectRolePreset;
  permissions?: ProjectPermission[];
}

export interface ContributorMemberPayload extends User {
  role_label: ProjectRoleLabel;
  permissions: ProjectPermission[];
  joined_at: string;
}

export interface ProjectMembersResponse {
  owner: ContributorMemberPayload;
  contributors: ContributorMemberPayload[];
}

export interface ProjectListResponse {
  projects: import('@/types').Project[];
}

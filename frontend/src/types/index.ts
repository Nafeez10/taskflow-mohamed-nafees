export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  email_verified: boolean;
  created_at?: string;
}

export type OrgPermission =
  | 'ORG_UPDATE'
  | 'ORG_DELETE'
  | 'ORG_CREATE_PROJECT'
  | 'ORG_MANAGE_MEMBERS'
  | 'ORG_VIEW_ALL_PROJECTS';

export type OrgRoleLabel = 'owner' | 'admin' | 'member' | 'custom';
export type OrgRolePreset = 'ADMIN' | 'MEMBER';

export type ProjectPermission =
  | 'PROJECT_VIEW'
  | 'PROJECT_UPDATE'
  | 'PROJECT_DELETE'
  | 'PROJECT_MANAGE_COLUMNS'
  | 'PROJECT_MANAGE_MEMBERS'
  | 'TASK_CREATE'
  | 'TASK_EDIT'
  | 'TASK_ASSIGN'
  | 'TASK_DELETE';

export type ProjectRoleLabel = 'owner' | 'maintainer' | 'editor' | 'viewer' | 'custom';
export type ProjectRolePreset = 'MAINTAINER' | 'EDITOR' | 'VIEWER';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  owner_id: string;
  role_label: OrgRoleLabel;
  my_permissions: OrgPermission[];
  created_at: string;
  updated_at: string;
}

export interface OrganizationMember extends User {
  role_label: OrgRoleLabel;
  permissions: OrgPermission[];
  joined_at: string;
}

export interface OrganizationMembersResponse {
  owner: OrganizationMember;
  members: OrganizationMember[];
}

export interface ProjectMember extends User {
  role: 'owner' | 'contributor';
  role_label?: ProjectRoleLabel;
  permissions?: ProjectPermission[];
  joined_at?: string;
}

export interface ProjectColumn {
  id: string;
  name: string;
  isDefault: boolean;
  order?: number;
}

export interface Project {
  id: string;
  organization_id: string;
  name: string;
  description?: string | null;
  owner_id: string;
  contributor_ids: string[];
  columns: ProjectColumn[];
  role_label: ProjectRoleLabel;
  my_permissions: ProjectPermission[];
  created_at: string;
  updated_at?: string;
  tasks?: Task[];
}

export type TaskStatus = string;
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  status_name?: string;
  priority: TaskPriority;
  project_id: string;
  assignee_ids: string[];
  column_id: string;
  due_date?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskWithProject extends Task {
  project: {
    id: string;
    name: string;
  };
  organization: {
    id: string;
    name: string;
  };
}

export interface ProjectInvitation {
  id: string;
  project_id: string;
  invitee_email: string;
  initial_preset: ProjectRolePreset;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  invited_by: {
    id: string;
    name: string;
    email: string;
  };
  expires_at: string;
  created_at: string;
}

export interface VerifyInvitationResponse {
  id: string;
  organization_name: string;
  project_name: string;
  inviter_name: string;
  invitee_email: string;
  initial_preset: ProjectRolePreset;
  account_exists: boolean;
  expires_at: string;
}

export interface MyInvitation {
  id: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  project: {
    id: string;
    name: string;
  };
  inviter_name: string;
  initial_preset: ProjectRolePreset;
  expires_at: string;
}

export interface AcceptInvitationResponse {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  project: {
    id: string;
    name: string;
  };
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}

export interface ApiError {
  error: string;
  message?: string;
  fields?: Record<string, string>;
}

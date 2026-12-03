import type { ProjectPermission, ProjectRoleLabel } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser, UserDto } from '../../shared/types/common.js';

export interface ProjectColumnRecord {
  id: string;
  projectId: string;
  slug: string;
  name: string;
  isDefault: boolean;
  position: number;
  createdAt: Date;
}

export interface ProjectRecord {
  id: string;
  organizationId: string;
  orgOwnerId: string;
  name: string;
  description: string | null;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectAccessRecord {
  project: ProjectRecord;
  isProjectOwner: boolean;
  isOrgOwner: boolean;
  isContributor: boolean;
  permissions: ProjectPermission[];
  columns: ProjectColumnRecord[];
  contributorIds: string[];
}

export interface ProjectContributorRecord {
  user: AuthenticatedUser;
  joinedAt: Date;
  permissions: ProjectPermission[];
}

export interface ProjectColumnDto {
  id: string;
  name: string;
  isDefault: boolean;
  order: number;
}

export interface ProjectDto {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  owner_id: string;
  contributor_ids: string[];
  columns: ProjectColumnDto[];
  role_label: ProjectRoleLabel;
  my_permissions: ProjectPermission[];
  created_at: string;
  updated_at: string;
}

export interface ProjectContributorDto extends UserDto {
  role_label: ProjectRoleLabel;
  permissions: ProjectPermission[];
  joined_at: string;
}

export interface ProjectMembersResponseDto {
  owner: ProjectContributorDto;
  contributors: ProjectContributorDto[];
}


import type { OrgPermission, OrgRoleLabel } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser, UserDto } from '../../shared/types/common.js';

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationAccessRecord {
  organization: OrganizationRecord;
  isOwner: boolean;
  isMember: boolean;
  permissions: OrgPermission[];
}

export interface OrganizationMemberRecord {
  user: AuthenticatedUser;
  joinedAt: Date;
  permissions: OrgPermission[];
}

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  owner_id: string;
  role_label: OrgRoleLabel;
  my_permissions: OrgPermission[];
  created_at: string;
  updated_at: string;
}

export interface OrganizationMemberDto extends UserDto {
  role_label: OrgRoleLabel;
  permissions: OrgPermission[];
  joined_at: string;
}

export interface OrganizationMembersResponseDto {
  owner: OrganizationMemberDto;
  members: OrganizationMemberDto[];
}


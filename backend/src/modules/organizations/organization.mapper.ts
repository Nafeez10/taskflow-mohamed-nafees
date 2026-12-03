import {
  ALL_ORG_PERMISSIONS,
  resolveOrgRoleLabel,
  type OrgPermission,
} from '../../shared/rbac/permissions.js';
import { UserMapper } from '../users/index.js';
import type {
  OrganizationAccessRecord,
  OrganizationDto,
  OrganizationMemberDto,
  OrganizationMemberRecord,
} from './organization.types.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';

export const OrganizationMapper = {
  toDto(access: OrganizationAccessRecord): OrganizationDto {
    const effectivePermissions: OrgPermission[] = access.isOwner
      ? [...ALL_ORG_PERMISSIONS]
      : access.permissions;

    return {
      id: access.organization.id,
      name: access.organization.name,
      slug: access.organization.slug,
      description: access.organization.description,
      owner_id: access.organization.ownerId,
      role_label: resolveOrgRoleLabel(access.isOwner, effectivePermissions),
      my_permissions: effectivePermissions,
      created_at: access.organization.createdAt.toISOString(),
      updated_at: access.organization.updatedAt.toISOString(),
    };
  },

  toOwnerMemberDto(owner: AuthenticatedUser, joinedAt: Date): OrganizationMemberDto {
    return {
      ...UserMapper.toDto(owner),
      role_label: 'owner',
      permissions: [...ALL_ORG_PERMISSIONS],
      joined_at: joinedAt.toISOString(),
    };
  },

  toMemberDto(member: OrganizationMemberRecord): OrganizationMemberDto {
    return {
      ...UserMapper.toDto(member.user),
      role_label: resolveOrgRoleLabel(false, member.permissions),
      permissions: member.permissions,
      joined_at: member.joinedAt.toISOString(),
    };
  },
};


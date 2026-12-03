import {
  ALL_PROJECT_PERMISSIONS,
  resolveProjectRoleLabel,
  type ProjectPermission,
} from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import { UserMapper } from '../users/index.js';
import type {
  ProjectAccessRecord,
  ProjectColumnDto,
  ProjectColumnRecord,
  ProjectContributorDto,
  ProjectContributorRecord,
  ProjectDto,
} from './project.types.js';

export const ProjectMapper = {
  columnToDto(col: ProjectColumnRecord): ProjectColumnDto {
    return {
      id: col.slug,
      name: col.name,
      isDefault: col.isDefault,
      order: col.position,
    };
  },

  toDto(access: ProjectAccessRecord): ProjectDto {
    const isEffectiveOwner = access.isProjectOwner || access.isOrgOwner;
    const effectivePermissions: ProjectPermission[] = isEffectiveOwner
      ? [...ALL_PROJECT_PERMISSIONS]
      : access.permissions;

    return {
      id: access.project.id,
      organization_id: access.project.organizationId,
      name: access.project.name,
      description: access.project.description,
      owner_id: access.project.ownerId,
      contributor_ids: access.contributorIds,
      columns: access.columns
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((c) => ProjectMapper.columnToDto(c)),
      role_label: resolveProjectRoleLabel(isEffectiveOwner, effectivePermissions),
      my_permissions: effectivePermissions,
      created_at: access.project.createdAt.toISOString(),
      updated_at: access.project.updatedAt.toISOString(),
    };
  },

  toOwnerContributorDto(owner: AuthenticatedUser, joinedAt: Date): ProjectContributorDto {
    return {
      ...UserMapper.toDto(owner),
      role_label: 'owner',
      permissions: [...ALL_PROJECT_PERMISSIONS],
      joined_at: joinedAt.toISOString(),
    };
  },

  toContributorDto(contributor: ProjectContributorRecord): ProjectContributorDto {
    return {
      ...UserMapper.toDto(contributor.user),
      role_label: resolveProjectRoleLabel(false, contributor.permissions),
      permissions: contributor.permissions,
      joined_at: contributor.joinedAt.toISOString(),
    };
  },
};


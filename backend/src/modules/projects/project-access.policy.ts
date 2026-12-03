import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import { AppError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import {
  ALL_PROJECT_PERMISSIONS,
  type ProjectPermission,
} from '../../shared/rbac/permissions.js';
import type { IProjectReader } from './project.repository.interface.js';
import type { ProjectAccessRecord } from './project.types.js';

export class ProjectAccessPolicy {
  public constructor(private readonly projectReader: IProjectReader) {}

  public isEffectiveOwner(access: ProjectAccessRecord): boolean {
    return access.isProjectOwner || access.isOrgOwner;
  }

  public getEffectivePermissions(access: ProjectAccessRecord): Set<ProjectPermission> {
    return new Set<ProjectPermission>(
      this.isEffectiveOwner(access) ? ALL_PROJECT_PERMISSIONS : access.permissions,
    );
  }

  public async assertMember(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<ProjectAccessRecord> {
    const access = await this.projectReader.findAccessForUser(projectId, userId, tx);
    if (!access) {
      throw new NotFoundError('Project not found');
    }
    if (!this.isEffectiveOwner(access) && !access.isContributor) {
      throw new ForbiddenError('You do not have access to this project');
    }
    return access;
  }

  public async assertPermission(
    projectId: string,
    userId: string,
    permission: ProjectPermission,
    tx?: TransactionContext,
  ): Promise<ProjectAccessRecord> {
    const access = await this.assertMember(projectId, userId, tx);
    if (this.isEffectiveOwner(access)) return access;

    if (!access.permissions.includes(permission)) {
      throw new ForbiddenError(`Missing required permission: ${permission}`);
    }
    return access;
  }

  public assertCanModifyContributor(
    actorAccess: ProjectAccessRecord,
    actorUserId: string,
    targetUserId: string,
    nextPermissions?: readonly ProjectPermission[],
  ): void {
    if (
      targetUserId === actorAccess.project.ownerId ||
      targetUserId === actorAccess.project.orgOwnerId
    ) {
      throw new AppError(
        400,
        'cannot_modify_owner',
        'Project or organization owner permissions cannot be modified',
      );
    }

    if (!nextPermissions) return;

    if (!this.isEffectiveOwner(actorAccess)) {
      if (nextPermissions.includes('PROJECT_DELETE')) {
        throw new ForbiddenError(
          'Only project or organization owners can grant PROJECT_DELETE',
          'privilege_escalation_denied',
        );
      }

      const actorPerms = this.getEffectivePermissions(actorAccess);
      for (const perm of nextPermissions) {
        if (!actorPerms.has(perm)) {
          throw new ForbiddenError(
            `Cannot grant permission ${perm} that you do not hold`,
            'privilege_escalation_denied',
          );
        }
      }

      if (actorUserId === targetUserId && !nextPermissions.includes('PROJECT_MANAGE_MEMBERS')) {
        throw new AppError(
          400,
          'cannot_revoke_own_admin',
          'You cannot revoke your own PROJECT_MANAGE_MEMBERS permission',
        );
      }
    }
  }
}


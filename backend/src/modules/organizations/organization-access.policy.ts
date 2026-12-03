import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import { AppError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import {
  ALL_ORG_PERMISSIONS,
  type OrgPermission,
} from '../../shared/rbac/permissions.js';
import type { IOrganizationReader } from './organization.repository.interface.js';
import type { OrganizationAccessRecord } from './organization.types.js';

export class OrganizationAccessPolicy {
  public constructor(private readonly orgReader: IOrganizationReader) {}

  public async assertMember(
    orgId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<OrganizationAccessRecord> {
    const access = await this.orgReader.findAccessForUser(orgId, userId, tx);
    if (!access) {
      throw new NotFoundError('Organization not found');
    }
    if (!access.isMember) {
      throw new ForbiddenError('You do not have access to this organization');
    }
    return access;
  }

  public async assertPermission(
    orgId: string,
    userId: string,
    permission: OrgPermission,
    tx?: TransactionContext,
  ): Promise<OrganizationAccessRecord> {
    const access = await this.assertMember(orgId, userId, tx);
    if (access.isOwner) return access;

    if (!access.permissions.includes(permission)) {
      throw new ForbiddenError(`Missing required permission: ${permission}`);
    }
    return access;
  }

  public getEffectivePermissions(access: OrganizationAccessRecord): Set<OrgPermission> {
    return new Set<OrgPermission>(access.isOwner ? ALL_ORG_PERMISSIONS : access.permissions);
  }

  public assertCanModifyMember(
    actorAccess: OrganizationAccessRecord,
    actorUserId: string,
    targetUserId: string,
    nextPermissions?: readonly OrgPermission[],
  ): void {
    if (actorAccess.organization.ownerId === targetUserId) {
      throw new AppError(
        400,
        'cannot_modify_owner',
        'Organization owner permissions cannot be modified',
      );
    }

    if (!nextPermissions) return;

    if (!actorAccess.isOwner) {
      if (nextPermissions.includes('ORG_DELETE')) {
        throw new ForbiddenError(
          'Only the organization owner can grant ORG_DELETE',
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

      if (actorUserId === targetUserId && !nextPermissions.includes('ORG_MANAGE_MEMBERS')) {
        throw new AppError(
          400,
          'cannot_revoke_own_admin',
          'You cannot revoke your own ORG_MANAGE_MEMBERS permission',
        );
      }
    }
  }
}


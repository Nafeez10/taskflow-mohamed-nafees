import type { Logger } from 'pino';
import type { IUnitOfWork } from '../../shared/database/unit-of-work.interface.js';
import { NotFoundError } from '../../shared/errors/app-error.js';
import {
  ORG_PRESET_PERMISSIONS,
  type OrgPermission,
} from '../../shared/rbac/permissions.js';
import { generateOpaqueToken } from '../../shared/security/crypto-hasher.js';
import type { AuthenticatedUser, UserDto } from '../../shared/types/common.js';
import { UserMapper } from '../users/index.js';
import type { OrganizationAccessPolicy } from './organization-access.policy.js';
import { OrganizationMapper } from './organization.mapper.js';
import type {
  IOrganizationReader,
  IOrganizationWriter,
} from './organization.repository.interface.js';
import type {
  OrganizationDto,
  OrganizationMemberDto,
  OrganizationMembersResponseDto,
} from './organization.types.js';
import type {
  CreateOrganizationInput,
  UpdateOrgMemberPermissionsInput,
  UpdateOrganizationInput,
} from './organization.validator.js';

function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || 'org';
}

export interface OrganizationFacadeDeps {
  unitOfWork: IUnitOfWork;
  orgReader: IOrganizationReader;
  orgWriter: IOrganizationWriter;
  orgPolicy: OrganizationAccessPolicy;
  logger: Logger;
}

export class OrganizationFacade {
  public constructor(private readonly deps: OrganizationFacadeDeps) {}

  private async generateUniqueSlug(name: string): Promise<string> {
    const base = slugifyOrgName(name);
    if (!(await this.deps.orgReader.slugExists(base))) {
      return base;
    }
    return `${base}-${generateOpaqueToken(3)}`;
  }

  public async listOrganizations(userId: string): Promise<OrganizationDto[]> {
    const accesses = await this.deps.orgReader.findAllAccessibleByUser(userId);
    return accesses.map((a) => OrganizationMapper.toDto(a));
  }

  public async createOrganization(
    userId: string,
    input: CreateOrganizationInput,
  ): Promise<OrganizationDto> {
    const slug = await this.generateUniqueSlug(input.name);
    const created = await this.deps.orgWriter.create({
      name: input.name,
      slug,
      description: input.description ?? null,
      ownerId: userId,
    });

    return OrganizationMapper.toDto({
      organization: created,
      isOwner: true,
      isMember: true,
      permissions: [],
    });
  }

  public async getOrganization(orgId: string, userId: string): Promise<OrganizationDto> {
    const access = await this.deps.orgPolicy.assertMember(orgId, userId);
    return OrganizationMapper.toDto(access);
  }

  public async updateOrganization(
    orgId: string,
    userId: string,
    input: UpdateOrganizationInput,
  ): Promise<OrganizationDto> {
    const access = await this.deps.orgPolicy.assertPermission(orgId, userId, 'ORG_UPDATE');
    const updated = await this.deps.orgWriter.update(orgId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    });

    return OrganizationMapper.toDto({
      ...access,
      organization: updated,
    });
  }

  public async deleteOrganization(orgId: string, userId: string): Promise<void> {
    await this.deps.orgPolicy.assertPermission(orgId, userId, 'ORG_DELETE');
    await this.deps.orgWriter.delete(orgId);
  }

  public async listMembers(
    orgId: string,
    userId: string,
  ): Promise<OrganizationMembersResponseDto> {
    await this.deps.orgPolicy.assertMember(orgId, userId);
    const result = await this.deps.orgReader.findMembers(orgId);
    if (!result) {
      throw new NotFoundError('Organization not found');
    }

    return {
      owner: OrganizationMapper.toOwnerMemberDto(result.owner, result.ownerCreatedAt),
      members: result.members.map((m) => OrganizationMapper.toMemberDto(m)),
    };
  }

  public async searchMembers(
    orgId: string,
    userId: string,
    query: string,
  ): Promise<UserDto[]> {
    await this.deps.orgPolicy.assertMember(orgId, userId);
    const users = await this.deps.orgReader.searchMembers(orgId, query);
    return users.map((u: AuthenticatedUser) => UserMapper.toDto(u));
  }

  public async updateMemberPermissions(
    orgId: string,
    actorUserId: string,
    targetUserId: string,
    input: UpdateOrgMemberPermissionsInput,
  ): Promise<OrganizationMemberDto> {
    const actorAccess = await this.deps.orgPolicy.assertPermission(
      orgId,
      actorUserId,
      'ORG_MANAGE_MEMBERS',
    );

    const requestedPermissions: OrgPermission[] = input.permissions
      ? Array.from(new Set(input.permissions))
      : [...ORG_PRESET_PERMISSIONS[input.preset ?? 'MEMBER']];

    this.deps.orgPolicy.assertCanModifyMember(
      actorAccess,
      actorUserId,
      targetUserId,
      requestedPermissions,
    );

    const targetAccess = await this.deps.orgReader.findAccessForUser(orgId, targetUserId);
    if (!targetAccess || !targetAccess.isMember) {
      throw new NotFoundError('Organization member not found');
    }

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      await this.deps.orgWriter.replaceMemberPermissions(
        orgId,
        targetUserId,
        requestedPermissions,
        tx,
      );
    });

    this.deps.logger.info(
      {
        audit: 'rbac_change',
        scope: 'organization',
        organizationId: orgId,
        actorUserId,
        targetUserId,
        previousPermissions: targetAccess.permissions,
        nextPermissions: requestedPermissions,
      },
      'Organization member permissions updated',
    );

    const refreshed = await this.deps.orgReader.findMembers(orgId);
    const member = refreshed?.members.find((m) => m.user.id === targetUserId);
    if (!member) {
      throw new NotFoundError('Organization member not found');
    }

    return OrganizationMapper.toMemberDto(member);
  }

  public async removeMember(
    orgId: string,
    actorUserId: string,
    targetUserId: string,
  ): Promise<void> {
    const actorAccess = await this.deps.orgPolicy.assertPermission(
      orgId,
      actorUserId,
      'ORG_MANAGE_MEMBERS',
    );

    this.deps.orgPolicy.assertCanModifyMember(actorAccess, actorUserId, targetUserId);

    const targetAccess = await this.deps.orgReader.findAccessForUser(orgId, targetUserId);
    if (!targetAccess || !targetAccess.isMember) {
      throw new NotFoundError('Organization member not found');
    }

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      await this.deps.orgWriter.removeMemberWithCleanup(orgId, targetUserId, tx);
    });

    this.deps.logger.info(
      {
        audit: 'org_member_removed',
        organizationId: orgId,
        actorUserId,
        targetUserId,
      },
      'Organization member removed with project & assignee cleanup',
    );
  }
}


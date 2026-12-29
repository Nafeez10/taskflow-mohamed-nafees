import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { OrgPermission } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type {
  CreateOrganizationData,
  IOrganizationReader,
  IOrganizationWriter,
  UpdateOrganizationData,
} from './organization.repository.interface.js';
import type {
  OrganizationAccessRecord,
  OrganizationMemberRecord,
  OrganizationRecord,
} from './organization.types.js';

const userSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  emailVerifiedAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export class PrismaOrganizationRepository implements IOrganizationReader, IOrganizationWriter {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async findById(
    id: string,
    tx?: TransactionContext,
  ): Promise<OrganizationRecord | null> {
    return this.client(tx).organization.findUnique({
      where: { id },
    });
  }

  public async slugExists(slug: string, tx?: TransactionContext): Promise<boolean> {
    const count = await this.client(tx).organization.count({
      where: { slug },
    });
    return count > 0;
  }

  public async findAccessForUser(
    orgId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<OrganizationAccessRecord | null> {
    const org = await this.client(tx).organization.findUnique({
      where: { id: orgId },
      include: {
        members: {
          where: { userId },
          include: {
            permissions: { select: { permission: true } },
          },
        },
      },
    });

    if (!org) return null;

    const isOwner = org.ownerId === userId;
    const memberRow = org.members[0];
    const isMember = isOwner || memberRow !== undefined;
    const permissions: OrgPermission[] = memberRow
      ? memberRow.permissions.map((p) => p.permission)
      : [];

    return {
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        description: org.description,
        ownerId: org.ownerId,
        createdAt: org.createdAt,
        updatedAt: org.updatedAt,
      },
      isOwner,
      isMember,
      permissions,
    };
  }

  public async findAllAccessibleByUser(userId: string): Promise<OrganizationAccessRecord[]> {
    const orgs = await this.db.organization.findMany({
      where: {
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        members: {
          where: { userId },
          include: {
            permissions: { select: { permission: true } },
          },
        },
      },
    });

    return orgs.map((org) => {
      const isOwner = org.ownerId === userId;
      const memberRow = org.members[0];
      return {
        organization: {
          id: org.id,
          name: org.name,
          slug: org.slug,
          description: org.description,
          ownerId: org.ownerId,
          createdAt: org.createdAt,
          updatedAt: org.updatedAt,
        },
        isOwner,
        isMember: true,
        permissions: memberRow ? memberRow.permissions.map((p) => p.permission) : [],
      };
    });
  }

  public async findMembers(orgId: string): Promise<{
    owner: AuthenticatedUser;
    ownerCreatedAt: Date;
    members: OrganizationMemberRecord[];
  } | null> {
    const org = await this.db.organization.findUnique({
      where: { id: orgId },
      include: {
        owner: { select: userSelect },
        members: {
          orderBy: { joinedAt: 'asc' },
          include: {
            user: { select: userSelect },
            permissions: { select: { permission: true } },
          },
        },
      },
    });

    if (!org) return null;

    return {
      owner: org.owner,
      ownerCreatedAt: org.createdAt,
      members: org.members.map((m) => ({
        user: m.user,
        joinedAt: m.joinedAt,
        permissions: m.permissions.map((p) => p.permission),
      })),
    };
  }

  public async searchMembers(orgId: string, query: string): Promise<AuthenticatedUser[]> {
    const q = query.trim();
    if (!q) return [];

    const org = await this.db.organization.findUnique({
      where: { id: orgId },
      select: { ownerId: true },
    });
    if (!org) return [];

    return this.db.user.findMany({
      where: {
        AND: [
          {
            OR: [
              { id: org.ownerId },
              { organizationMembers: { some: { organizationId: orgId } } },
            ],
          },
          {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
              { username: { contains: q, mode: 'insensitive' } },
            ],
          },
        ],
      },
      select: userSelect,
      take: 5,
    });
  }

  public async create(
    data: CreateOrganizationData,
    tx?: TransactionContext,
  ): Promise<OrganizationRecord> {
    return this.client(tx).organization.create({
      data: {
        name: data.name.trim(),
        slug: data.slug,
        description: data.description,
        ownerId: data.ownerId,
      },
    });
  }

  public async update(
    id: string,
    data: UpdateOrganizationData,
    tx?: TransactionContext,
  ): Promise<OrganizationRecord> {
    const updatePayload: Prisma.OrganizationUpdateInput = {};
    if (data.name !== undefined) {
      updatePayload.name = data.name.trim();
    }
    if (data.description !== undefined) {
      updatePayload.description = data.description;
    }

    return this.client(tx).organization.update({
      where: { id },
      data: updatePayload,
    });
  }

  public async delete(id: string, tx?: TransactionContext): Promise<void> {
    await this.client(tx).organization.delete({
      where: { id },
    });
  }

  public async ensureMember(
    orgId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<void> {
    await this.client(tx).organizationMember.upsert({
      where: {
        organizationId_userId: { organizationId: orgId, userId },
      },
      create: {
        organizationId: orgId,
        userId,
      },
      update: {},
    });
  }

  public async replaceMemberPermissions(
    orgId: string,
    userId: string,
    permissions: readonly OrgPermission[],
    tx?: TransactionContext,
  ): Promise<void> {
    const db = this.client(tx);
    // Without the lock, two simultaneous changes would store the union of both sets.
    await db.$queryRaw`SELECT 1 FROM "organization_members" WHERE "organization_id" = ${orgId}::uuid AND "user_id" = ${userId}::uuid FOR UPDATE`;
    await db.organizationMemberPermission.deleteMany({
      where: { organizationId: orgId, userId },
    });

    if (permissions.length > 0) {
      await db.organizationMemberPermission.createMany({
        data: permissions.map((permission) => ({
          organizationId: orgId,
          userId,
          permission,
        })),
        skipDuplicates: true,
      });
    }
  }

  public async removeMemberWithCleanup(
    orgId: string,
    userId: string,
    tx: TransactionContext,
  ): Promise<void> {
    const org = await tx.organization.findUnique({
      where: { id: orgId },
      select: {
        ownerId: true,
        projects: { select: { id: true } },
      },
    });
    if (!org) return;

    const projectIds = org.projects.map((p) => p.id);
    const targetUser = await tx.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    if (projectIds.length > 0) {
      // Transfer ownership of any projects created by the removed member back to the org owner.
      await tx.project.updateMany({
        where: { organizationId: orgId, ownerId: userId },
        data: { ownerId: org.ownerId },
      });

      await tx.taskAssignee.deleteMany({
        where: {
          userId,
          task: { column: { projectId: { in: projectIds } } },
        },
      });

      await tx.projectContributor.deleteMany({
        where: {
          userId,
          projectId: { in: projectIds },
        },
      });

      if (targetUser) {
        await tx.projectInvitation.updateMany({
          where: {
            projectId: { in: projectIds },
            inviteeEmail: targetUser.email,
            status: 'PENDING',
          },
          data: { status: 'REVOKED' },
        });
      }
    }

    await tx.organizationMember.delete({
      where: {
        organizationId_userId: { organizationId: orgId, userId },
      },
    });
  }
}


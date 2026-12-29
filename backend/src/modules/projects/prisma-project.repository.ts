import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { ProjectPermission } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type {
  CreateProjectData,
  IProjectReader,
  IProjectWriter,
  UpdateProjectData,
} from './project.repository.interface.js';
import type {
  ProjectAccessRecord,
  ProjectContributorRecord,
  ProjectRecord,
} from './project.types.js';

const userSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  emailVerifiedAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

function buildProjectInclude(userId: string): {
  organization: {
    select: {
      ownerId: true;
      members: {
        where: { userId: string };
        select: { permissions: { select: { permission: true } } };
      };
    };
  };
  columns: { orderBy: { position: 'asc' } };
  contributors: {
    select: {
      userId: true;
      permissions: { select: { permission: true } };
    };
  };
} {
  return {
    organization: {
      select: {
        ownerId: true,
        members: {
          where: { userId },
          select: {
            permissions: { select: { permission: true } },
          },
        },
      },
    },
    columns: { orderBy: { position: 'asc' } },
    contributors: {
      select: {
        userId: true,
        permissions: { select: { permission: true } },
      },
    },
  };
}

type ProjectWithAccessPayload = Prisma.ProjectGetPayload<{
  include: ReturnType<typeof buildProjectInclude>;
}>;

function mapPayloadToAccess(
  row: ProjectWithAccessPayload,
  userId: string,
): ProjectAccessRecord {
  const isProjectOwner = row.ownerId === userId;
  const isOrgOwner = row.organization.ownerId === userId;
  const contributorRow = row.contributors.find((c) => c.userId === userId);
  const isContributor = contributorRow !== undefined;

  const orgPerms = row.organization.members[0]?.permissions.map((p) => p.permission) ?? [];
  const hasOrgViewAll = orgPerms.includes('ORG_VIEW_ALL_PROJECTS');

  const permissions = new Set<ProjectPermission>(
    contributorRow ? contributorRow.permissions.map((p) => p.permission) : [],
  );
  if (hasOrgViewAll) {
    permissions.add('PROJECT_VIEW');
  }

  return {
    project: {
      id: row.id,
      organizationId: row.organizationId,
      orgOwnerId: row.organization.ownerId,
      name: row.name,
      description: row.description,
      ownerId: row.ownerId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
    isProjectOwner,
    isOrgOwner,
    isContributor: isContributor || hasOrgViewAll,
    permissions: Array.from(permissions),
    columns: row.columns,
    contributorIds: row.contributors.map((c) => c.userId),
  };
}

export class PrismaProjectRepository implements IProjectReader, IProjectWriter {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async findAccessForUser(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<ProjectAccessRecord | null> {
    const row = await this.client(tx).project.findUnique({
      where: { id: projectId },
      include: buildProjectInclude(userId),
    });
    if (!row) return null;
    return mapPayloadToAccess(row, userId);
  }

  public async listInOrganizationForUser(
    orgId: string,
    userId: string,
    includeAllInOrg: boolean,
  ): Promise<ProjectAccessRecord[]> {
    const rows = await this.db.project.findMany({
      where: includeAllInOrg
        ? { organizationId: orgId }
        : {
            organizationId: orgId,
            OR: [{ ownerId: userId }, { contributors: { some: { userId } } }],
          },
      orderBy: { createdAt: 'desc' },
      include: buildProjectInclude(userId),
    });

    return rows.map((row) => mapPayloadToAccess(row, userId));
  }

  public async findMembers(projectId: string): Promise<{
    owner: AuthenticatedUser;
    ownerCreatedAt: Date;
    contributors: ProjectContributorRecord[];
  } | null> {
    const project = await this.db.project.findUnique({
      where: { id: projectId },
      include: {
        owner: { select: userSelect },
        contributors: {
          orderBy: { joinedAt: 'asc' },
          include: {
            user: { select: userSelect },
            permissions: { select: { permission: true } },
          },
        },
      },
    });

    if (!project) return null;

    return {
      owner: project.owner,
      ownerCreatedAt: project.createdAt,
      contributors: project.contributors.map((c) => ({
        user: c.user,
        joinedAt: c.joinedAt,
        permissions: c.permissions.map((p) => p.permission),
      })),
    };
  }

  public async isProjectMemberOrOwner(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<boolean> {
    const count = await this.client(tx).project.count({
      where: {
        id: projectId,
        OR: [
          { ownerId: userId },
          { organization: { ownerId: userId } },
          { contributors: { some: { userId } } },
        ],
      },
    });
    return count > 0;
  }

  public async create(
    data: CreateProjectData,
    tx?: TransactionContext,
  ): Promise<ProjectRecord> {
    const created = await this.client(tx).project.create({
      data: {
        organizationId: data.organizationId,
        name: data.name.trim(),
        description: data.description,
        ownerId: data.ownerId,
      },
      include: {
        organization: { select: { ownerId: true } },
      },
    });

    return {
      id: created.id,
      organizationId: created.organizationId,
      orgOwnerId: created.organization.ownerId,
      name: created.name,
      description: created.description,
      ownerId: created.ownerId,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  public async update(
    projectId: string,
    data: UpdateProjectData,
    tx?: TransactionContext,
  ): Promise<ProjectRecord> {
    const updatePayload: Prisma.ProjectUpdateInput = {};
    if (data.name !== undefined) {
      updatePayload.name = data.name.trim();
    }
    if (data.description !== undefined) {
      updatePayload.description = data.description;
    }

    const updated = await this.client(tx).project.update({
      where: { id: projectId },
      data: updatePayload,
      include: {
        organization: { select: { ownerId: true } },
      },
    });

    return {
      id: updated.id,
      organizationId: updated.organizationId,
      orgOwnerId: updated.organization.ownerId,
      name: updated.name,
      description: updated.description,
      ownerId: updated.ownerId,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  public async delete(projectId: string, tx?: TransactionContext): Promise<void> {
    await this.client(tx).project.delete({
      where: { id: projectId },
    });
  }

  public async ensureContributor(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<void> {
    await this.client(tx).projectContributor.upsert({
      where: {
        projectId_userId: { projectId, userId },
      },
      create: { projectId, userId },
      update: {},
    });
  }

  public async replaceContributorPermissions(
    projectId: string,
    userId: string,
    permissions: readonly ProjectPermission[],
    tx?: TransactionContext,
  ): Promise<void> {
    const db = this.client(tx);
    // Without the lock, two simultaneous changes would store the union of both sets.
    await db.$queryRaw`SELECT 1 FROM "project_contributors" WHERE "project_id" = ${projectId}::uuid AND "user_id" = ${userId}::uuid FOR UPDATE`;
    await db.projectContributorPermission.deleteMany({
      where: { projectId, userId },
    });

    if (permissions.length > 0) {
      await db.projectContributorPermission.createMany({
        data: permissions.map((permission) => ({
          projectId,
          userId,
          permission,
        })),
        skipDuplicates: true,
      });
    }
  }

  public async removeContributorWithCleanup(
    projectId: string,
    userId: string,
    tx: TransactionContext,
  ): Promise<void> {
    await tx.taskAssignee.deleteMany({
      where: {
        userId,
        task: { column: { projectId } },
      },
    });

    await tx.projectContributor.delete({
      where: {
        projectId_userId: { projectId, userId },
      },
    });
  }
}

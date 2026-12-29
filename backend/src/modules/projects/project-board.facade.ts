import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { IUnitOfWork } from '../../shared/database/unit-of-work.interface.js';
import { AppError, NotFoundError } from '../../shared/errors/app-error.js';
import {
  normalizeProjectPermissions,
  PROJECT_PRESET_PERMISSIONS,
  type ProjectPermission,
} from '../../shared/rbac/permissions.js';
import type { OrganizationAccessPolicy } from '../organizations/index.js';
import type { ProjectAccessPolicy } from './project-access.policy.js';
import { ProjectMapper } from './project.mapper.js';
import type {
  IColumnReader,
  IColumnWriter,
  IProjectReader,
  IProjectTaskCleanupPort,
  IProjectWriter,
} from './project.repository.interface.js';
import type {
  ProjectColumnDto,
  ProjectContributorDto,
  ProjectDto,
  ProjectMembersResponseDto,
} from './project.types.js';
import type {
  CreateColumnInput,
  CreateProjectInput,
  UpdateProjectInput,
  UpdateProjectMemberPermissionsInput,
} from './project.validator.js';

const DEFAULT_PROJECT_COLUMNS: readonly { slug: string; name: string; position: number }[] = [
  { slug: 'todo', name: 'To Do', position: 0 },
  { slug: 'in_progress', name: 'In Progress', position: 1 },
  { slug: 'done', name: 'Done', position: 2 },
];

export interface ProjectBoardFacadeDeps {
  unitOfWork: IUnitOfWork;
  orgPolicy: OrganizationAccessPolicy;
  projectReader: IProjectReader;
  projectWriter: IProjectWriter;
  columnReader: IColumnReader;
  columnWriter: IColumnWriter;
  projectPolicy: ProjectAccessPolicy;
  taskCleanup: IProjectTaskCleanupPort;
  logger: Logger;
}

export class ProjectBoardFacade {
  public constructor(private readonly deps: ProjectBoardFacadeDeps) {}

  public async listProjectsInOrganization(
    orgId: string,
    userId: string,
  ): Promise<ProjectDto[]> {
    const orgAccess = await this.deps.orgPolicy.assertMember(orgId, userId);
    const includeAll =
      orgAccess.isOwner || orgAccess.permissions.includes('ORG_VIEW_ALL_PROJECTS');

    const accesses = await this.deps.projectReader.listInOrganizationForUser(
      orgId,
      userId,
      includeAll,
    );
    return accesses.map((a) => ProjectMapper.toDto(a));
  }

  public async createProjectInOrganization(
    orgId: string,
    userId: string,
    input: CreateProjectInput,
  ): Promise<ProjectDto> {
    const orgAccess = await this.deps.orgPolicy.assertPermission(
      orgId,
      userId,
      'ORG_CREATE_PROJECT',
    );

    const { project, columns } = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const createdProject = await this.deps.projectWriter.create(
        {
          organizationId: orgId,
          name: input.name,
          description: input.description ?? null,
          ownerId: userId,
        },
        tx,
      );

      const createdColumns = await this.deps.columnWriter.createMany(
        DEFAULT_PROJECT_COLUMNS.map((col) => ({
          projectId: createdProject.id,
          slug: col.slug,
          name: col.name,
          isDefault: true,
          position: col.position,
        })),
        tx,
      );

      return { project: createdProject, columns: createdColumns };
    });

    return ProjectMapper.toDto({
      project,
      isProjectOwner: true,
      isOrgOwner: orgAccess.isOwner,
      isContributor: false,
      permissions: [],
      columns,
      contributorIds: [],
    });
  }

  public async getProjectDetail(projectId: string, userId: string): Promise<ProjectDto> {
    const access = await this.deps.projectPolicy.assertPermission(
      projectId,
      userId,
      'PROJECT_VIEW',
    );
    return ProjectMapper.toDto(access);
  }

  public async updateProject(
    projectId: string,
    userId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDto> {
    const access = await this.deps.projectPolicy.assertPermission(
      projectId,
      userId,
      'PROJECT_UPDATE',
    );
    const updated = await this.deps.projectWriter.update(projectId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    });

    return ProjectMapper.toDto({
      ...access,
      project: updated,
    });
  }

  public async deleteProject(projectId: string, userId: string): Promise<void> {
    await this.deps.projectPolicy.assertPermission(projectId, userId, 'PROJECT_DELETE');
    await this.deps.projectWriter.delete(projectId);
  }

  public async addColumn(
    projectId: string,
    userId: string,
    input: CreateColumnInput,
  ): Promise<ProjectColumnDto> {
    await this.deps.projectPolicy.assertPermission(
      projectId,
      userId,
      'PROJECT_MANAGE_COLUMNS',
    );

    const created = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const nextPos = await this.deps.columnReader.getNextPosition(projectId, tx);
      return this.deps.columnWriter.create(
        {
          projectId,
          slug: randomUUID(),
          name: input.name.trim(),
          isDefault: false,
          position: nextPos,
        },
        tx,
      );
    });

    return ProjectMapper.columnToDto(created);
  }

  public async deleteColumn(
    projectId: string,
    columnSlug: string,
    userId: string,
  ): Promise<void> {
    await this.deps.projectPolicy.assertPermission(
      projectId,
      userId,
      'PROJECT_MANAGE_COLUMNS',
    );

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const targetColumn = await this.deps.columnReader.findByProjectAndSlug(
        projectId,
        columnSlug,
        tx,
      );
      if (!targetColumn) {
        throw new NotFoundError('Column not found');
      }
      if (targetColumn.isDefault) {
        throw new AppError(400, 'cannot_delete_default', 'Default columns cannot be deleted');
      }

      const todoColumn = await this.deps.columnReader.findByProjectAndSlug(
        projectId,
        'todo',
        tx,
      );
      if (!todoColumn) {
        throw new AppError(500, 'internal_error', 'Project default To Do column is missing');
      }

      // Without the lock, a task added after the move would be deleted by the column's cascade.
      await this.deps.columnWriter.lockById(targetColumn.id, tx);
      await this.deps.taskCleanup.moveTasksToColumn(targetColumn.id, todoColumn.id, tx);
      await this.deps.columnWriter.deleteById(targetColumn.id, tx);
    });
  }

  public async listMembers(
    projectId: string,
    userId: string,
  ): Promise<ProjectMembersResponseDto> {
    await this.deps.projectPolicy.assertPermission(projectId, userId, 'PROJECT_VIEW');
    const result = await this.deps.projectReader.findMembers(projectId);
    if (!result) {
      throw new NotFoundError('Project not found');
    }

    return {
      owner: ProjectMapper.toOwnerContributorDto(result.owner, result.ownerCreatedAt),
      contributors: result.contributors.map((c) => ProjectMapper.toContributorDto(c)),
    };
  }

  public async updateContributorPermissions(
    projectId: string,
    actorUserId: string,
    targetUserId: string,
    input: UpdateProjectMemberPermissionsInput,
  ): Promise<ProjectContributorDto> {
    const actorAccess = await this.deps.projectPolicy.assertPermission(
      projectId,
      actorUserId,
      'PROJECT_MANAGE_MEMBERS',
    );

    const rawPermissions: ProjectPermission[] = input.permissions
      ? input.permissions
      : [...PROJECT_PRESET_PERMISSIONS[input.preset ?? 'EDITOR']];
    const requestedPermissions = normalizeProjectPermissions(rawPermissions);

    this.deps.projectPolicy.assertCanModifyContributor(
      actorAccess,
      actorUserId,
      targetUserId,
      requestedPermissions,
    );

    const targetAccess = await this.deps.projectReader.findAccessForUser(projectId, targetUserId);
    if (!targetAccess || !actorAccess.contributorIds.includes(targetUserId)) {
      throw new NotFoundError('Project contributor not found');
    }

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      await this.deps.projectWriter.replaceContributorPermissions(
        projectId,
        targetUserId,
        requestedPermissions,
        tx,
      );
    });

    this.deps.logger.info(
      {
        audit: 'rbac_change',
        scope: 'project',
        projectId,
        actorUserId,
        targetUserId,
        previousPermissions: targetAccess.permissions,
        nextPermissions: requestedPermissions,
      },
      'Project contributor permissions updated',
    );

    const refreshed = await this.deps.projectReader.findMembers(projectId);
    const updated = refreshed?.contributors.find((c) => c.user.id === targetUserId);
    if (!updated) {
      throw new NotFoundError('Project contributor not found');
    }

    return ProjectMapper.toContributorDto(updated);
  }

  public async removeContributor(
    projectId: string,
    actorUserId: string,
    targetUserId: string,
  ): Promise<void> {
    const actorAccess = await this.deps.projectPolicy.assertPermission(
      projectId,
      actorUserId,
      'PROJECT_MANAGE_MEMBERS',
    );

    this.deps.projectPolicy.assertCanModifyContributor(actorAccess, actorUserId, targetUserId);

    if (!actorAccess.contributorIds.includes(targetUserId)) {
      throw new NotFoundError('Project contributor not found');
    }

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      await this.deps.projectWriter.removeContributorWithCleanup(projectId, targetUserId, tx);
    });
  }
}

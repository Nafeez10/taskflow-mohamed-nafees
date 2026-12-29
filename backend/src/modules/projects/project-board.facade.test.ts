import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { IUnitOfWork, TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import { AppError, ForbiddenError } from '../../shared/errors/app-error.js';
import type { ProjectPermission } from '../../shared/rbac/permissions.js';
import type { IOrganizationReader } from '../organizations/index.js';
import { OrganizationAccessPolicy } from '../organizations/organization-access.policy.js';
import { ProjectAccessPolicy } from './project-access.policy.js';
import { ProjectBoardFacade } from './project-board.facade.js';
import type {
  CreateColumnData,
  CreateProjectData,
  IColumnReader,
  IColumnWriter,
  IProjectReader,
  IProjectTaskCleanupPort,
  IProjectWriter,
} from './project.repository.interface.js';
import type { ProjectAccessRecord, ProjectColumnRecord, ProjectRecord } from './project.types.js';

const silentLogger = pino({ level: 'silent' });

class FakeUnitOfWork implements IUnitOfWork {
  public async runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return work({} as TransactionContext);
  }
}

describe('ProjectBoardFacade', () => {
  it('creates default columns on project creation, blocks default column delete, and migrates tasks on custom column delete', async () => {
    const projects: ProjectRecord[] = [];
    const columns: ProjectColumnRecord[] = [];
    const contributorPerms = new Map<string, ProjectPermission[]>();
    const moveTasksSpy = vi.fn(() => Promise.resolve());

    const orgReader: Pick<IOrganizationReader, 'findAccessForUser'> = {
      findAccessForUser: (orgId: string, userId: string) =>
        Promise.resolve({
          organization: {
            id: orgId,
            name: 'Org',
            slug: 'org',
            description: null,
            ownerId: 'owner-1',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          isOwner: userId === 'owner-1',
          isMember: true,
          permissions: [],
        }),
    };

    const projectReader: IProjectReader = {
      findAccessForUser: (projectId: string, userId: string) => {
        const p = projects.find((x) => x.id === projectId);
        if (!p) return Promise.resolve(null);
        const perms = contributorPerms.get(`${projectId}:${userId}`);
        const record: ProjectAccessRecord = {
          project: p,
          isProjectOwner: p.ownerId === userId,
          isOrgOwner: p.orgOwnerId === userId,
          isContributor: perms !== undefined,
          permissions: perms ?? [],
          columns: columns.filter((c) => c.projectId === projectId),
          contributorIds: ['contrib-1'],
        };
        return Promise.resolve(record);
      },
      listInOrganizationForUser: () => Promise.resolve([]),
      findMembers: () => Promise.resolve(null),
      isProjectMemberOrOwner: () => Promise.resolve(true),
    };

    const projectWriter: IProjectWriter = {
      create: (data: CreateProjectData) => {
        const p: ProjectRecord = {
          id: 'proj-1',
          organizationId: data.organizationId,
          orgOwnerId: 'owner-1',
          name: data.name,
          description: data.description,
          ownerId: data.ownerId,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        projects.push(p);
        return Promise.resolve(p);
      },
      update: () => Promise.reject(new Error('unused')),
      delete: () => Promise.resolve(),
      ensureContributor: () => Promise.resolve(),
      replaceContributorPermissions: () => Promise.resolve(),
      removeContributorWithCleanup: () => Promise.resolve(),
    };

    const columnReader: IColumnReader = {
      findByProjectAndSlug: (projectId: string, slug: string) =>
        Promise.resolve(
          columns.find((c) => c.projectId === projectId && c.slug === slug) ?? null,
        ),
      listByProject: (projectId: string) =>
        Promise.resolve(columns.filter((c) => c.projectId === projectId)),
      getNextPosition: (projectId: string) => {
        const max = Math.max(-1, ...columns.filter((c) => c.projectId === projectId).map((c) => c.position));
        return Promise.resolve(max + 1);
      },
    };

    const columnWriter: IColumnWriter = {
      create: (data: CreateColumnData) => {
        const col: ProjectColumnRecord = {
          id: `col-${String(columns.length + 1)}`,
          ...data,
          createdAt: new Date(),
        };
        columns.push(col);
        return Promise.resolve(col);
      },
      createMany: async (items: readonly CreateColumnData[]) => {
        const created: ProjectColumnRecord[] = [];
        for (const item of items) {
          created.push(await columnWriter.create(item));
        }
        return created;
      },
      lockById: () => Promise.resolve(),
      deleteById: (colId: string) => {
        const idx = columns.findIndex((c) => c.id === colId);
        if (idx >= 0) columns.splice(idx, 1);
        return Promise.resolve();
      },
    };

    const taskCleanup: IProjectTaskCleanupPort = {
      moveTasksToColumn: moveTasksSpy,
    };

    const facade = new ProjectBoardFacade({
      unitOfWork: new FakeUnitOfWork(),
      orgPolicy: new OrganizationAccessPolicy(orgReader as IOrganizationReader),
      projectReader,
      projectWriter,
      columnReader,
      columnWriter,
      projectPolicy: new ProjectAccessPolicy(projectReader),
      taskCleanup,
      logger: silentLogger,
    });

    // Contributor cannot create project in org without ORG_CREATE_PROJECT
    await expect(
      facade.createProjectInOrganization('org-1', 'contrib-1', { name: 'Unauthorized' }),
    ).rejects.toThrow(ForbiddenError);

    // Owner creates project with 3 default columns
    const project = await facade.createProjectInOrganization('org-1', 'owner-1', {
      name: 'Core Platform',
    });
    expect(project.columns.map((c) => c.id)).toEqual(['todo', 'in_progress', 'done']);

    // Editor contributor cannot delete project
    contributorPerms.set('proj-1:contrib-1', ['PROJECT_VIEW', 'TASK_CREATE', 'TASK_EDIT']);
    await expect(facade.deleteProject('proj-1', 'contrib-1')).rejects.toThrow(ForbiddenError);

    // Cannot delete default column
    await expect(facade.deleteColumn('proj-1', 'todo', 'owner-1')).rejects.toThrow(AppError);

    // Custom column add & delete migrates tasks to todo
    const qaCol = await facade.addColumn('proj-1', 'owner-1', { name: 'QA' });
    await facade.deleteColumn('proj-1', qaCol.id, 'owner-1');
    expect(moveTasksSpy).toHaveBeenCalledTimes(1);
  });
});


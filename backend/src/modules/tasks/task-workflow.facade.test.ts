import { describe, expect, it } from 'vitest';
import type { IUnitOfWork, TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import type { ProjectPermission } from '../../shared/rbac/permissions.js';
import { OrganizationAccessPolicy, type IOrganizationReader } from '../organizations/index.js';
import {
  ProjectAccessPolicy,
  type IColumnReader,
  type IProjectReader,
} from '../projects/index.js';
import { TaskWorkflowFacade } from './task-workflow.facade.js';
import type { ITaskReader, ITaskWriter, UpdateTaskData } from './task.repository.interface.js';
import type { TaskRecord } from './task.types.js';

class FakeUnitOfWork implements IUnitOfWork {
  public async runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return work({} as TransactionContext);
  }
}

describe('TaskWorkflowFacade orthogonal RBAC', () => {
  it('enforces TASK_EDIT separately from TASK_ASSIGN', async () => {
    const permsByUser = new Map<string, ProjectPermission[]>([
      ['assigner-only', ['PROJECT_VIEW', 'TASK_ASSIGN']],
      ['editor-only', ['PROJECT_VIEW', 'TASK_EDIT']],
    ]);

    const task: TaskRecord = {
      id: 'task-1',
      columnId: 'col-todo',
      title: 'Build Auth',
      description: null,
      priority: 'high',
      dueDate: null,
      position: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      column: { id: 'col-todo', projectId: 'proj-1', slug: 'todo', name: 'To Do' },
      assigneeIds: [],
    };

    const projectReader: Pick<IProjectReader, 'findAccessForUser' | 'isProjectMemberOrOwner'> = {
      findAccessForUser: (projectId: string, userId: string) =>
        Promise.resolve({
          project: {
            id: projectId,
            organizationId: 'org-1',
            orgOwnerId: 'owner-1',
            name: 'Apollo',
            description: null,
            ownerId: 'owner-1',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          isProjectOwner: false,
          isOrgOwner: false,
          isContributor: permsByUser.has(userId),
          permissions: permsByUser.get(userId) ?? [],
          columns: [],
          contributorIds: ['assigner-only', 'editor-only'],
        }),
      isProjectMemberOrOwner: () => Promise.resolve(true),
    };

    const taskReader: Pick<ITaskReader, 'findById'> = {
      findById: () => Promise.resolve(task),
    };

    const taskWriter: Pick<ITaskWriter, 'update'> = {
      update: (_id: string, data: UpdateTaskData) =>
        Promise.resolve({
          ...task,
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.assigneeIds !== undefined ? { assigneeIds: [...data.assigneeIds] } : {}),
        }),
    };

    const facade = new TaskWorkflowFacade({
      unitOfWork: new FakeUnitOfWork(),
      orgPolicy: new OrganizationAccessPolicy({} as IOrganizationReader),
      projectPolicy: new ProjectAccessPolicy(projectReader as IProjectReader),
      projectReader: projectReader as IProjectReader,
      columnReader: {} as IColumnReader,
      taskReader: taskReader as ITaskReader,
      taskWriter: taskWriter as ITaskWriter,
    });

    // assigner-only can assign without TASK_EDIT
    const assigned = await facade.updateTask('task-1', 'assigner-only', {
      assignee_ids: ['editor-only'],
    });
    expect(assigned.assignee_ids).toEqual(['editor-only']);

    // assigner-only cannot edit title
    await expect(
      facade.updateTask('task-1', 'assigner-only', { title: 'Changed' }),
    ).rejects.toThrow(ForbiddenError);

    // editor-only cannot assign without TASK_ASSIGN
    await expect(
      facade.updateTask('task-1', 'editor-only', { assignee_ids: ['editor-only'] }),
    ).rejects.toThrow(ForbiddenError);
  });
});


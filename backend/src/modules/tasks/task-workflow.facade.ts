import type { IUnitOfWork } from '../../shared/database/unit-of-work.interface.js';
import { NotFoundError, ValidationError } from '../../shared/errors/app-error.js';
import type { OrganizationAccessPolicy } from '../organizations/index.js';
import type {
  IColumnReader,
  IProjectReader,
  ProjectAccessPolicy,
} from '../projects/index.js';
import { TaskMapper } from './task.mapper.js';
import type { ITaskReader, ITaskWriter } from './task.repository.interface.js';
import type { TaskDto, TaskWithProjectDto } from './task.types.js';
import type {
  CreateTaskInput,
  TaskFiltersInput,
  UpdateTaskInput,
} from './task.validator.js';

function parseDueDate(raw: string | null | undefined): Date | null {
  if (raw === undefined || raw === null || raw.trim() === '') {
    return null;
  }
  return new Date(raw);
}

export interface TaskWorkflowFacadeDeps {
  unitOfWork: IUnitOfWork;
  orgPolicy: OrganizationAccessPolicy;
  projectPolicy: ProjectAccessPolicy;
  projectReader: IProjectReader;
  columnReader: IColumnReader;
  taskReader: ITaskReader;
  taskWriter: ITaskWriter;
}

export class TaskWorkflowFacade {
  public constructor(private readonly deps: TaskWorkflowFacadeDeps) {}

  private async assertValidAssignees(
    projectId: string,
    assigneeIds: readonly string[],
  ): Promise<string[]> {
    const uniqueIds = Array.from(new Set(assigneeIds));
    for (const assigneeId of uniqueIds) {
      const isMember = await this.deps.projectReader.isProjectMemberOrOwner(
        projectId,
        assigneeId,
      );
      if (!isMember) {
        throw new ValidationError({
          assignee_ids: `User ${assigneeId} is not a member of this project`,
        });
      }
    }
    return uniqueIds;
  }

  public async listProjectTasks(
    projectId: string,
    userId: string,
    filters: TaskFiltersInput,
  ): Promise<TaskDto[]> {
    await this.deps.projectPolicy.assertPermission(projectId, userId, 'PROJECT_VIEW');
    const tasks = await this.deps.taskReader.listByProject(projectId, {
      status: filters.status,
      assignee: filters.assignee,
    });
    return tasks.map((t) => TaskMapper.toDto(t));
  }

  public async createTask(
    projectId: string,
    userId: string,
    input: CreateTaskInput,
  ): Promise<TaskDto> {
    await this.deps.projectPolicy.assertPermission(projectId, userId, 'TASK_CREATE');

    let uniqueAssignees: string[] = [];
    if (input.assignee_ids.length > 0) {
      await this.deps.projectPolicy.assertPermission(projectId, userId, 'TASK_ASSIGN');
      uniqueAssignees = await this.assertValidAssignees(projectId, input.assignee_ids);
    }

    const columnSlug = input.column_id ?? input.status ?? 'todo';
    const column = await this.deps.columnReader.findByProjectAndSlug(projectId, columnSlug);
    if (!column) {
      throw new ValidationError({ column_id: `Column "${columnSlug}" does not exist` });
    }

    const created = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const nextPos = await this.deps.taskReader.getNextPositionInColumn(column.id, tx);
      return this.deps.taskWriter.create(
        {
          columnId: column.id,
          title: input.title,
          description: input.description && input.description.length > 0 ? input.description : null,
          priority: input.priority,
          dueDate: parseDueDate(input.due_date),
          position: nextPos,
          assigneeIds: uniqueAssignees,
        },
        tx,
      );
    });

    return TaskMapper.toDto(created);
  }

  public async updateTask(
    taskId: string,
    userId: string,
    input: UpdateTaskInput,
  ): Promise<TaskDto> {
    const existing = await this.deps.taskReader.findById(taskId);
    if (!existing) {
      throw new NotFoundError('Task not found');
    }

    const projectId = existing.column.projectId;
    const isEditingFields =
      input.title !== undefined ||
      input.description !== undefined ||
      input.priority !== undefined ||
      input.column_id !== undefined ||
      input.status !== undefined ||
      input.due_date !== undefined;

    if (isEditingFields) {
      await this.deps.projectPolicy.assertPermission(projectId, userId, 'TASK_EDIT');
    } else {
      await this.deps.projectPolicy.assertPermission(projectId, userId, 'PROJECT_VIEW');
    }

    let uniqueAssignees: string[] | undefined;
    if (input.assignee_ids !== undefined) {
      await this.deps.projectPolicy.assertPermission(projectId, userId, 'TASK_ASSIGN');
      uniqueAssignees = await this.assertValidAssignees(projectId, input.assignee_ids);
    }

    let resolvedColumnId: string | undefined;
    const requestedSlug = input.column_id ?? input.status;
    if (requestedSlug !== undefined) {
      const targetColumn = await this.deps.columnReader.findByProjectAndSlug(
        projectId,
        requestedSlug,
      );
      if (!targetColumn) {
        throw new ValidationError({ column_id: `Column "${requestedSlug}" does not exist` });
      }
      resolvedColumnId = targetColumn.id;
    }

    const updated = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      return this.deps.taskWriter.update(
        taskId,
        {
          ...(resolvedColumnId !== undefined ? { columnId: resolvedColumnId } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? {
                description:
                  input.description === null || input.description === ''
                    ? null
                    : input.description,
              }
            : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.due_date !== undefined ? { dueDate: parseDueDate(input.due_date) } : {}),
          ...(uniqueAssignees !== undefined ? { assigneeIds: uniqueAssignees } : {}),
        },
        tx,
      );
    });

    return TaskMapper.toDto(updated);
  }

  public async deleteTask(taskId: string, userId: string): Promise<void> {
    const existing = await this.deps.taskReader.findById(taskId);
    if (!existing) {
      throw new NotFoundError('Task not found');
    }

    await this.deps.projectPolicy.assertPermission(
      existing.column.projectId,
      userId,
      'TASK_DELETE',
    );
    await this.deps.taskWriter.delete(taskId);
  }

  public async listMyTasks(
    userId: string,
    organizationId?: string,
  ): Promise<TaskWithProjectDto[]> {
    if (organizationId) {
      await this.deps.orgPolicy.assertMember(organizationId, userId);
    }
    const tasks = await this.deps.taskReader.listAssignedToUser(userId, organizationId);
    return tasks.map((t) => TaskMapper.toWithProjectDto(t));
  }
}

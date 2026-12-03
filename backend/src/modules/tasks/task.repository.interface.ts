import type { TaskPriority } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { IProjectTaskCleanupPort } from '../projects/index.js';
import type { TaskRecord, TaskWithProjectRecord } from './task.types.js';

export interface TaskListFilters {
  status?: string | undefined;
  assignee?: string | undefined;
}

export interface CreateTaskData {
  columnId: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: Date | null;
  position: number;
  assigneeIds: readonly string[];
}

export interface UpdateTaskData {
  columnId?: string | undefined;
  title?: string | undefined;
  description?: string | null | undefined;
  priority?: TaskPriority | undefined;
  dueDate?: Date | null | undefined;
  assigneeIds?: readonly string[] | undefined;
}

export interface ITaskReader {
  findById(taskId: string, tx?: TransactionContext): Promise<TaskRecord | null>;
  listByProject(projectId: string, filters: TaskListFilters): Promise<TaskRecord[]>;
  listAssignedToUser(
    userId: string,
    organizationId?: string,
  ): Promise<TaskWithProjectRecord[]>;
  getNextPositionInColumn(columnId: string, tx?: TransactionContext): Promise<number>;
}

export interface ITaskWriter extends IProjectTaskCleanupPort {
  create(data: CreateTaskData, tx?: TransactionContext): Promise<TaskRecord>;
  update(taskId: string, data: UpdateTaskData, tx: TransactionContext): Promise<TaskRecord>;
  delete(taskId: string, tx?: TransactionContext): Promise<void>;
}


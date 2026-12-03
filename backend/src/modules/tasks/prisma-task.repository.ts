import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type {
  CreateTaskData,
  ITaskReader,
  ITaskWriter,
  TaskListFilters,
  UpdateTaskData,
} from './task.repository.interface.js';
import type { TaskRecord, TaskWithProjectRecord } from './task.types.js';

const taskInclude = {
  column: {
    select: {
      id: true,
      projectId: true,
      slug: true,
      name: true,
    },
  },
  assignees: {
    select: { userId: true },
  },
} satisfies Prisma.TaskInclude;

const taskWithProjectInclude = {
  column: {
    select: {
      id: true,
      projectId: true,
      slug: true,
      name: true,
      project: {
        select: {
          id: true,
          name: true,
          organization: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  },
  assignees: {
    select: { userId: true },
  },
} satisfies Prisma.TaskInclude;

type TaskPayload = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;
type TaskWithProjectPayload = Prisma.TaskGetPayload<{ include: typeof taskWithProjectInclude }>;

function mapTask(row: TaskPayload): TaskRecord {
  return {
    id: row.id,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    priority: row.priority,
    dueDate: row.dueDate,
    position: row.position,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    column: row.column,
    assigneeIds: row.assignees.map((a) => a.userId),
  };
}

function mapTaskWithProject(row: TaskWithProjectPayload): TaskWithProjectRecord {
  return {
    id: row.id,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    priority: row.priority,
    dueDate: row.dueDate,
    position: row.position,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    column: {
      id: row.column.id,
      projectId: row.column.projectId,
      slug: row.column.slug,
      name: row.column.name,
    },
    assigneeIds: row.assignees.map((a) => a.userId),
    project: row.column.project,
  };
}

export class PrismaTaskRepository implements ITaskReader, ITaskWriter {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async findById(taskId: string, tx?: TransactionContext): Promise<TaskRecord | null> {
    const row = await this.client(tx).task.findUnique({
      where: { id: taskId },
      include: taskInclude,
    });
    return row ? mapTask(row) : null;
  }

  public async listByProject(
    projectId: string,
    filters: TaskListFilters,
  ): Promise<TaskRecord[]> {
    const where: Prisma.TaskWhereInput = {
      column: {
        projectId,
        ...(filters.status ? { slug: filters.status } : {}),
      },
      ...(filters.assignee
        ? { assignees: { some: { userId: filters.assignee } } }
        : {}),
    };

    const rows = await this.db.task.findMany({
      where,
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: taskInclude,
    });

    return rows.map(mapTask);
  }

  public async listAssignedToUser(
    userId: string,
    organizationId?: string,
  ): Promise<TaskWithProjectRecord[]> {
    const rows = await this.db.task.findMany({
      where: {
        assignees: { some: { userId } },
        column: {
          project: {
            ...(organizationId ? { organizationId } : {}),
            OR: [
              { ownerId: userId },
              { organization: { ownerId: userId } },
              { contributors: { some: { userId } } },
            ],
          },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
      include: taskWithProjectInclude,
    });

    return rows.map(mapTaskWithProject);
  }

  public async getNextPositionInColumn(
    columnId: string,
    tx?: TransactionContext,
  ): Promise<number> {
    const agg = await this.client(tx).task.aggregate({
      where: { columnId },
      _max: { position: true },
    });
    return (agg._max.position ?? -1) + 1;
  }

  public async create(data: CreateTaskData, tx?: TransactionContext): Promise<TaskRecord> {
    const created = await this.client(tx).task.create({
      data: {
        columnId: data.columnId,
        title: data.title.trim(),
        description: data.description,
        priority: data.priority,
        dueDate: data.dueDate,
        position: data.position,
        ...(data.assigneeIds.length > 0
          ? {
              assignees: {
                create: data.assigneeIds.map((userId) => ({ userId })),
              },
            }
          : {}),
      },
      include: taskInclude,
    });

    return mapTask(created);
  }

  public async update(
    taskId: string,
    data: UpdateTaskData,
    tx: TransactionContext,
  ): Promise<TaskRecord> {
    const updatePayload: Prisma.TaskUpdateInput = {};
    if (data.columnId !== undefined) {
      updatePayload.column = { connect: { id: data.columnId } };
    }
    if (data.title !== undefined) {
      updatePayload.title = data.title.trim();
    }
    if (data.description !== undefined) {
      updatePayload.description = data.description;
    }
    if (data.priority !== undefined) {
      updatePayload.priority = data.priority;
    }
    if (data.dueDate !== undefined) {
      updatePayload.dueDate = data.dueDate;
    }

    if (data.assigneeIds !== undefined) {
      await tx.taskAssignee.deleteMany({ where: { taskId } });
      if (data.assigneeIds.length > 0) {
        await tx.taskAssignee.createMany({
          data: data.assigneeIds.map((userId) => ({ taskId, userId })),
          skipDuplicates: true,
        });
      }
    }

    const updated = await tx.task.update({
      where: { id: taskId },
      data: updatePayload,
      include: taskInclude,
    });

    return mapTask(updated);
  }

  public async delete(taskId: string, tx?: TransactionContext): Promise<void> {
    await this.client(tx).task.delete({
      where: { id: taskId },
    });
  }

  public async moveTasksToColumn(
    fromColumnId: string,
    toColumnId: string,
    tx: TransactionContext,
  ): Promise<void> {
    await tx.task.updateMany({
      where: { columnId: fromColumnId },
      data: { columnId: toColumnId },
    });
  }
}


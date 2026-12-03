import type {
  TaskDto,
  TaskRecord,
  TaskWithProjectDto,
  TaskWithProjectRecord,
} from './task.types.js';

export const TaskMapper = {
  toDto(task: TaskRecord): TaskDto {
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.column.slug,
      status_name: task.column.name,
      priority: task.priority,
      project_id: task.column.projectId,
      assignee_ids: task.assigneeIds,
      column_id: task.column.slug,
      due_date: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
      created_at: task.createdAt.toISOString(),
      updated_at: task.updatedAt.toISOString(),
    };
  },

  toWithProjectDto(task: TaskWithProjectRecord): TaskWithProjectDto {
    return {
      ...TaskMapper.toDto(task),
      project: {
        id: task.project.id,
        name: task.project.name,
      },
      organization: {
        id: task.project.organization.id,
        name: task.project.organization.name,
      },
    };
  },
};


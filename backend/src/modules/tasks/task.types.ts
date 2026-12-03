import type { TaskPriority } from '@prisma/client';

export type { TaskPriority };

export interface TaskRecord {
  id: string;
  columnId: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: Date | null;
  position: number;
  createdAt: Date;
  updatedAt: Date;
  column: {
    id: string;
    projectId: string;
    slug: string;
    name: string;
  };
  assigneeIds: string[];
}

export interface TaskWithProjectRecord extends TaskRecord {
  project: {
    id: string;
    name: string;
    organization: {
      id: string;
      name: string;
    };
  };
}

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  status: string;
  status_name: string;
  priority: TaskPriority;
  project_id: string;
  assignee_ids: string[];
  column_id: string;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskWithProjectDto extends TaskDto {
  project: {
    id: string;
    name: string;
  };
  organization: {
    id: string;
    name: string;
  };
}


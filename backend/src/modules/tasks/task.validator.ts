import { z } from 'zod';

const dueDateSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || !Number.isNaN(Date.parse(val)),
    'Invalid due date format',
  );

export const projectParamsForTasksSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
});

export const taskIdParamsSchema = z.object({
  id: z.string().uuid('Invalid task ID'),
});

export const taskFiltersQuerySchema = z.object({
  status: z.string().trim().min(1).max(64).optional(),
  assignee: z.string().uuid('Invalid assignee ID').optional(),
});

export const myTasksQuerySchema = z.object({
  organizationId: z.string().uuid('Invalid organization ID').optional(),
});

export const createTaskBodySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().max(1000).optional(),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  assignee_ids: z.array(z.string().uuid('Invalid assignee ID')).default([]),
  column_id: z.string().trim().min(1).max(64).optional(),
  status: z.string().trim().min(1).max(64).optional(),
  due_date: dueDateSchema.nullable().optional(),
});

export const updateTaskBodySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  assignee_ids: z.array(z.string().uuid('Invalid assignee ID')).optional(),
  column_id: z.string().trim().min(1).max(64).optional(),
  status: z.string().trim().min(1).max(64).optional(),
  due_date: dueDateSchema.nullable().optional(),
});

export type TaskFiltersInput = z.infer<typeof taskFiltersQuerySchema>;
export type MyTasksQueryInput = z.infer<typeof myTasksQuerySchema>;
export type CreateTaskInput = z.infer<typeof createTaskBodySchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskBodySchema>;


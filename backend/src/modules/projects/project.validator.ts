import { z } from 'zod';
import { DELEGATABLE_PROJECT_PERMISSIONS } from '../../shared/rbac/permissions.js';

const delegatableProjectPermissionSet = new Set<string>(DELEGATABLE_PROJECT_PERMISSIONS);

export const projectIdParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
});

export const projectColumnParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
  columnId: z.string().trim().min(1, 'Column ID is required').max(64),
});

export const projectMemberParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
  userId: z.string().uuid('Invalid user ID'),
});

export const createProjectBodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  description: z.string().trim().max(500).optional(),
});

export const updateProjectBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'At least one field must be provided',
  });

export const createColumnBodySchema = z.object({
  name: z.string().trim().min(1, 'Column name is required').max(80),
});

export const updateProjectMemberPermissionsBodySchema = z
  .object({
    preset: z.enum(['MAINTAINER', 'EDITOR', 'VIEWER']).optional(),
    permissions: z
      .array(
        z.enum([
          'PROJECT_VIEW',
          'PROJECT_UPDATE',
          'PROJECT_DELETE',
          'PROJECT_MANAGE_COLUMNS',
          'PROJECT_MANAGE_MEMBERS',
          'TASK_CREATE',
          'TASK_EDIT',
          'TASK_ASSIGN',
          'TASK_DELETE',
        ]),
      )
      .optional(),
  })
  .refine((data) => data.preset !== undefined || data.permissions !== undefined, {
    message: 'Either preset or permissions must be provided',
  })
  .superRefine((data, ctx) => {
    if (data.permissions?.some((p) => !delegatableProjectPermissionSet.has(p))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['permissions'],
        message: 'PROJECT_DELETE cannot be delegated to non-owners',
      });
    }
  });

export type CreateProjectInput = z.infer<typeof createProjectBodySchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectBodySchema>;
export type CreateColumnInput = z.infer<typeof createColumnBodySchema>;
export type UpdateProjectMemberPermissionsInput = z.infer<
  typeof updateProjectMemberPermissionsBodySchema
>;


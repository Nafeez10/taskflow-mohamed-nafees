import { z } from 'zod';
import { DELEGATABLE_ORG_PERMISSIONS } from '../../shared/rbac/permissions.js';

const delegatableOrgPermissionSet = new Set<string>(DELEGATABLE_ORG_PERMISSIONS);

export const orgIdParamsSchema = z.object({
  orgId: z.string().uuid('Invalid organization ID'),
});

export const orgMemberParamsSchema = z.object({
  orgId: z.string().uuid('Invalid organization ID'),
  userId: z.string().uuid('Invalid user ID'),
});

export const createOrganizationBodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  description: z.string().trim().max(500).optional(),
});

export const updateOrganizationBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'At least one field must be provided',
  });

export const updateOrgMemberPermissionsBodySchema = z
  .object({
    preset: z.enum(['ADMIN', 'MEMBER']).optional(),
    permissions: z
      .array(
        z.enum([
          'ORG_UPDATE',
          'ORG_DELETE',
          'ORG_CREATE_PROJECT',
          'ORG_MANAGE_MEMBERS',
          'ORG_VIEW_ALL_PROJECTS',
        ]),
      )
      .optional(),
  })
  .refine((data) => data.preset !== undefined || data.permissions !== undefined, {
    message: 'Either preset or permissions must be provided',
  })
  .superRefine((data, ctx) => {
    if (data.permissions?.some((p) => !delegatableOrgPermissionSet.has(p))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['permissions'],
        message: 'ORG_DELETE cannot be delegated to non-owners',
      });
    }
  });

export const searchOrgMembersQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationBodySchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationBodySchema>;
export type UpdateOrgMemberPermissionsInput = z.infer<
  typeof updateOrgMemberPermissionsBodySchema
>;


import { z } from 'zod';

export const projectIdForInviteParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
});

export const projectInvitationParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
  invitationId: z.string().uuid('Invalid invitation ID'),
});

export const invitationIdParamsSchema = z.object({
  invitationId: z.string().uuid('Invalid invitation ID'),
});

export const createInvitationBodySchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(255),
  preset: z.enum(['MAINTAINER', 'EDITOR', 'VIEWER']).default('EDITOR'),
});

export const verifyInvitationQuerySchema = z.object({
  token: z.string().trim().min(16, 'Invitation token is required'),
});

export const acceptInvitationBodySchema = z.object({
  token: z.string().trim().min(16, 'Invitation token is required'),
});

export type CreateInvitationInput = z.infer<typeof createInvitationBodySchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationBodySchema>;


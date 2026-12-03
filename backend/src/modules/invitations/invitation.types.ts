import type { InvitationStatus } from '@prisma/client';
import type { ProjectRolePreset } from '../../shared/rbac/permissions.js';

export type { InvitationStatus, ProjectRolePreset };

export interface InvitationRecord {
  id: string;
  projectId: string;
  invitedById: string;
  inviteeEmail: string;
  tokenHash: string;
  initialPreset: ProjectRolePreset;
  status: InvitationStatus;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
  project: {
    id: string;
    name: string;
    ownerId: string;
    organization: {
      id: string;
      name: string;
      slug: string;
      ownerId: string;
    };
  };
  invitedBy: {
    id: string;
    name: string;
    email: string;
  };
}

export interface ProjectInvitationDto {
  id: string;
  project_id: string;
  invitee_email: string;
  initial_preset: ProjectRolePreset;
  status: InvitationStatus;
  invited_by: {
    id: string;
    name: string;
    email: string;
  };
  expires_at: string;
  created_at: string;
}

export interface VerifyInvitationDto {
  id: string;
  organization_name: string;
  project_name: string;
  inviter_name: string;
  invitee_email: string;
  initial_preset: ProjectRolePreset;
  account_exists: boolean;
  expires_at: string;
}

export interface MyInvitationDto {
  id: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  project: {
    id: string;
    name: string;
  };
  inviter_name: string;
  initial_preset: ProjectRolePreset;
  expires_at: string;
}

export interface AcceptInvitationResultDto {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  project: {
    id: string;
    name: string;
  };
}

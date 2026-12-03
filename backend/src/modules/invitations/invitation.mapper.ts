import type {
  AcceptInvitationResultDto,
  InvitationRecord,
  MyInvitationDto,
  ProjectInvitationDto,
  VerifyInvitationDto,
} from './invitation.types.js';

export const InvitationMapper = {
  toProjectDto(inv: InvitationRecord): ProjectInvitationDto {
    return {
      id: inv.id,
      project_id: inv.projectId,
      invitee_email: inv.inviteeEmail,
      initial_preset: inv.initialPreset,
      status: inv.status,
      invited_by: inv.invitedBy,
      expires_at: inv.expiresAt.toISOString(),
      created_at: inv.createdAt.toISOString(),
    };
  },

  toVerifyDto(inv: InvitationRecord, accountExists: boolean): VerifyInvitationDto {
    return {
      id: inv.id,
      organization_name: inv.project.organization.name,
      project_name: inv.project.name,
      inviter_name: inv.invitedBy.name,
      invitee_email: inv.inviteeEmail,
      initial_preset: inv.initialPreset,
      account_exists: accountExists,
      expires_at: inv.expiresAt.toISOString(),
    };
  },

  toMyDto(inv: InvitationRecord): MyInvitationDto {
    return {
      id: inv.id,
      organization: {
        id: inv.project.organization.id,
        name: inv.project.organization.name,
        slug: inv.project.organization.slug,
      },
      project: {
        id: inv.project.id,
        name: inv.project.name,
      },
      inviter_name: inv.invitedBy.name,
      initial_preset: inv.initialPreset,
      expires_at: inv.expiresAt.toISOString(),
    };
  },

  toAcceptResultDto(inv: InvitationRecord): AcceptInvitationResultDto {
    return {
      organization: {
        id: inv.project.organization.id,
        name: inv.project.organization.name,
        slug: inv.project.organization.slug,
      },
      project: {
        id: inv.project.id,
        name: inv.project.name,
      },
    };
  },
};


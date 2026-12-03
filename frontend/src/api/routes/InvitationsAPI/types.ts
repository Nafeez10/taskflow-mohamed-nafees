import type {
  AcceptInvitationResponse,
  MyInvitation,
  ProjectInvitation,
  ProjectRolePreset,
  VerifyInvitationResponse,
} from '@/types';

export interface CreateInvitationPayload {
  email: string;
  preset?: ProjectRolePreset;
}

export interface ProjectInvitationsListResponse {
  invitations: ProjectInvitation[];
}

export interface MyInvitationsListResponse {
  invitations: MyInvitation[];
}

export type {
  AcceptInvitationResponse,
  MyInvitation,
  ProjectInvitation,
  VerifyInvitationResponse,
};


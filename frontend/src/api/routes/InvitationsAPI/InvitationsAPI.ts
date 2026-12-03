import useSWR from 'swr';
import axiosInstance from '@/api/axios/axiosInstance';
import { swrFetcher } from '@/api/swrFetcher';
import type {
  AcceptInvitationResponse,
  ProjectInvitation,
  VerifyInvitationResponse,
} from '@/types';
import type {
  CreateInvitationPayload,
  MyInvitationsListResponse,
  ProjectInvitationsListResponse,
} from './types';

export const InvitationsAPI = {
  createForProject: (projectId: string, payload: CreateInvitationPayload) =>
    axiosInstance
      .post<ProjectInvitation>(`/projects/${projectId}/invitations`, payload)
      .then((res) => res.data),

  resendForProject: (projectId: string, invitationId: string) =>
    axiosInstance
      .post<ProjectInvitation>(`/projects/${projectId}/invitations/${invitationId}/resend`)
      .then((res) => res.data),

  revokeForProject: (projectId: string, invitationId: string) =>
    axiosInstance
      .delete(`/projects/${projectId}/invitations/${invitationId}`)
      .then((res) => res.data),

  verify: (token: string) =>
    axiosInstance
      .get<VerifyInvitationResponse>(`/invitations/verify?token=${encodeURIComponent(token)}`)
      .then((res) => res.data),

  acceptByToken: (token: string) =>
    axiosInstance
      .post<AcceptInvitationResponse>('/invitations/accept', { token })
      .then((res) => res.data),

  acceptById: (invitationId: string) =>
    axiosInstance
      .post<AcceptInvitationResponse>(`/invitations/${invitationId}/accept`)
      .then((res) => res.data),

  declineById: (invitationId: string) =>
    axiosInstance.post(`/invitations/${invitationId}/decline`).then((res) => res.data),
};

export const useProjectInvitations = (projectId: string | undefined, enabled = true) => {
  const { data, error, isLoading, mutate } = useSWR<ProjectInvitationsListResponse>(
    projectId && enabled ? `/projects/${projectId}/invitations` : null,
    swrFetcher,
  );
  return {
    invitations: data?.invitations ?? [],
    error,
    isLoading,
    mutate,
  };
};

export const useMyInvitations = () => {
  const { data, error, isLoading, mutate } = useSWR<MyInvitationsListResponse>(
    '/invitations/mine',
    swrFetcher,
  );
  return {
    invitations: data?.invitations ?? [],
    error,
    isLoading,
    mutate,
  };
};

export type {
  CreateInvitationPayload,
  ProjectInvitationsListResponse,
  MyInvitationsListResponse,
};


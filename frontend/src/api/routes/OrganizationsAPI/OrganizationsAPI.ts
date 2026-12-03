import useSWR from 'swr';
import axiosInstance from '@/api/axios/axiosInstance';
import { swrFetcher } from '@/api/swrFetcher';
import type {
  Organization,
  OrganizationMember,
  OrganizationMembersResponse,
  User,
} from '@/types';
import type {
  CreateOrganizationPayload,
  OrganizationListResponse,
  UpdateOrganizationPayload,
  UpdateOrgMemberPermissionsPayload,
} from './types';

export const OrganizationsAPI = {
  create: (data: CreateOrganizationPayload) =>
    axiosInstance.post<Organization>('/organizations', data).then((res) => res.data),

  update: (orgId: string, data: UpdateOrganizationPayload) =>
    axiosInstance.patch<Organization>(`/organizations/${orgId}`, data).then((res) => res.data),

  delete: (orgId: string) =>
    axiosInstance.delete(`/organizations/${orgId}`).then((res) => res.data),

  searchMembers: (orgId: string, query: string) =>
    axiosInstance
      .get<User[]>(`/organizations/${orgId}/members/search?q=${encodeURIComponent(query)}`)
      .then((res) => res.data),

  updateMemberPermissions: (
    orgId: string,
    userId: string,
    payload: UpdateOrgMemberPermissionsPayload,
  ) =>
    axiosInstance
      .patch<OrganizationMember>(`/organizations/${orgId}/members/${userId}/permissions`, payload)
      .then((res) => res.data),

  removeMember: (orgId: string, userId: string) =>
    axiosInstance
      .delete(`/organizations/${orgId}/members/${userId}`)
      .then((res) => res.data),
};

export const useOrganizations = () => {
  const { data, error, isLoading, mutate } = useSWR<OrganizationListResponse>(
    '/organizations',
    swrFetcher,
  );
  return {
    organizations: data?.organizations ?? [],
    error,
    isLoading,
    mutate,
  };
};

export const useOrganization = (orgId: string | undefined) => {
  const { data, error, isLoading, mutate } = useSWR<Organization>(
    orgId ? `/organizations/${orgId}` : null,
    swrFetcher,
  );
  return {
    organization: data ?? null,
    error,
    isLoading,
    mutate,
  };
};

export const useOrganizationMembers = (orgId: string | undefined) => {
  const { data, error, isLoading, mutate } = useSWR<OrganizationMembersResponse>(
    orgId ? `/organizations/${orgId}/members` : null,
    swrFetcher,
  );
  return {
    owner: data?.owner ?? null,
    members: data?.members ?? [],
    error,
    isLoading,
    mutate,
  };
};

export type {
  CreateOrganizationPayload,
  UpdateOrganizationPayload,
  UpdateOrgMemberPermissionsPayload,
  OrganizationListResponse,
};


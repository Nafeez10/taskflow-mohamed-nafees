import useSWR from 'swr';
import axiosInstance from '@/api/axios/axiosInstance';
import { swrFetcher } from '@/api/swrFetcher';
import type { Project, ProjectColumn, ProjectMember } from '@/types';
import type {
  AddColumnPayload,
  ContributorMemberPayload,
  CreateProjectPayload,
  ProjectListResponse,
  ProjectMembersResponse,
  UpdateProjectMemberPermissionsPayload,
  UpdateProjectPayload,
} from './types';

export const ProjectsAPI = {
  createInOrganization: (orgId: string, data: CreateProjectPayload) =>
    axiosInstance
      .post<Project>(`/organizations/${orgId}/projects`, data)
      .then((response) => response.data),

  update: (id: string, data: UpdateProjectPayload) =>
    axiosInstance.patch<Project>(`/projects/${id}`, data).then((response) => response.data),

  delete: (id: string) =>
    axiosInstance.delete(`/projects/${id}`).then((response) => response.data),

  updateMemberPermissions: (
    projectId: string,
    userId: string,
    payload: UpdateProjectMemberPermissionsPayload,
  ) =>
    axiosInstance
      .patch<ContributorMemberPayload>(`/projects/${projectId}/members/${userId}/permissions`, payload)
      .then((response) => response.data),

  removeContributor: (projectId: string, userId: string) =>
    axiosInstance
      .delete(`/projects/${projectId}/contributors/${userId}`)
      .then((response) => response.data),

  addColumn: (projectId: string, payload: AddColumnPayload) =>
    axiosInstance
      .post<ProjectColumn>(`/projects/${projectId}/columns`, payload)
      .then((response) => response.data),

  deleteColumn: (projectId: string, columnId: string) =>
    axiosInstance
      .delete(`/projects/${projectId}/columns/${columnId}`)
      .then((response) => response.data),
};

export const useProjects = (orgId: string | undefined) => {
  const { data, error, isLoading, mutate } = useSWR<ProjectListResponse>(
    orgId ? `/organizations/${orgId}/projects` : null,
    swrFetcher,
  );
  return {
    projects: data?.projects ?? [],
    error,
    isLoading,
    mutate,
  };
};

export const useProject = (id: string | undefined) => {
  const { data, error, isLoading, mutate } = useSWR<Project>(
    id ? `/projects/${id}` : null,
    swrFetcher,
  );
  return { project: data ?? null, error, isLoading, mutate };
};

export const useProjectMembers = (projectId: string | undefined) => {
  const { data, error, isLoading, mutate } = useSWR<ProjectMembersResponse>(
    projectId ? `/projects/${projectId}/members` : null,
    swrFetcher,
  );

  const owner: ProjectMember | null = data?.owner ? { ...data.owner, role: 'owner' } : null;

  const contributors: ProjectMember[] = (data?.contributors ?? []).map((user) => ({
    ...user,
    role: 'contributor',
  }));

  const allMembers: ProjectMember[] = owner ? [owner, ...contributors] : contributors;

  return { owner, contributors, allMembers, error, isLoading, mutate };
};

export type {
  CreateProjectPayload,
  UpdateProjectPayload,
  AddColumnPayload,
  UpdateProjectMemberPermissionsPayload,
  ContributorMemberPayload,
  ProjectMembersResponse,
  ProjectListResponse,
};

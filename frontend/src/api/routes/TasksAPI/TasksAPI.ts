import useSWR from 'swr';
import axiosInstance from '@/api/axios/axiosInstance';
import { swrFetcher } from '@/api/swrFetcher';
import type { Task } from '@/types';
import type {
  CreateTaskPayload,
  UpdateTaskPayload,
  TaskFilterPayload,
  TaskListResponse,
  MyTaskListResponse,
} from './types';

export const TasksAPI = {
  create: (projectId: string, data: CreateTaskPayload) =>
    axiosInstance
      .post<Task>(`/projects/${projectId}/tasks`, data)
      .then((response) => response.data),

  update: (taskId: string, data: UpdateTaskPayload) =>
    axiosInstance.patch<Task>(`/tasks/${taskId}`, data).then((response) => response.data),

  delete: (taskId: string) =>
    axiosInstance.delete(`/tasks/${taskId}`).then((response) => response.data),
};

export const useTasks = (projectId: string | undefined, filters?: TaskFilterPayload) => {
  const params = new URLSearchParams();
  if (filters?.assignee) params.set('assignee', filters.assignee);
  const queryString = params.toString();

  const key = projectId
    ? `/projects/${projectId}/tasks${queryString ? `?${queryString}` : ''}`
    : null;

  const { data, error, isLoading, mutate } = useSWR<TaskListResponse>(key, swrFetcher);

  return {
    tasks: data?.tasks ?? [],
    error,
    isLoading,
    mutate,
  };
};

export const useMyTasks = (organizationId?: string) => {
  const key = organizationId
    ? `/tasks/mine?organizationId=${encodeURIComponent(organizationId)}`
    : '/tasks/mine';
  const { data, error, isLoading, mutate } = useSWR<MyTaskListResponse>(key, swrFetcher);

  return {
    tasks: data?.tasks ?? [],
    error,
    isLoading,
    mutate,
  };
};

export type {
  CreateTaskPayload,
  UpdateTaskPayload,
  TaskFilterPayload,
  TaskListResponse,
  MyTaskListResponse,
};

import type {
  Organization,
  OrganizationMember,
  OrganizationMembersResponse,
  OrgPermission,
  OrgRolePreset,
} from '@/types';

export interface CreateOrganizationPayload {
  name: string;
  description?: string;
}

export interface UpdateOrganizationPayload {
  name?: string;
  description?: string | null;
}

export interface UpdateOrgMemberPermissionsPayload {
  preset?: OrgRolePreset;
  permissions?: OrgPermission[];
}

export interface OrganizationListResponse {
  organizations: Organization[];
}

export type { OrganizationMember, OrganizationMembersResponse };


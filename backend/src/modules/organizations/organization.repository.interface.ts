import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { OrgPermission } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type {
  OrganizationAccessRecord,
  OrganizationMemberRecord,
  OrganizationRecord,
} from './organization.types.js';

export interface CreateOrganizationData {
  name: string;
  slug: string;
  description: string | null;
  ownerId: string;
}

export interface UpdateOrganizationData {
  name?: string | undefined;
  description?: string | null | undefined;
}

export interface IOrganizationReader {
  findById(id: string, tx?: TransactionContext): Promise<OrganizationRecord | null>;
  findAccessForUser(
    orgId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<OrganizationAccessRecord | null>;
  findAllAccessibleByUser(userId: string): Promise<OrganizationAccessRecord[]>;
  findMembers(orgId: string): Promise<{
    owner: AuthenticatedUser;
    ownerCreatedAt: Date;
    members: OrganizationMemberRecord[];
  } | null>;
  searchMembers(orgId: string, query: string): Promise<AuthenticatedUser[]>;
  slugExists(slug: string, tx?: TransactionContext): Promise<boolean>;
}

export interface IOrganizationWriter {
  create(data: CreateOrganizationData, tx?: TransactionContext): Promise<OrganizationRecord>;
  update(
    id: string,
    data: UpdateOrganizationData,
    tx?: TransactionContext,
  ): Promise<OrganizationRecord>;
  delete(id: string, tx?: TransactionContext): Promise<void>;
  ensureMember(
    orgId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<void>;
  replaceMemberPermissions(
    orgId: string,
    userId: string,
    permissions: readonly OrgPermission[],
    tx?: TransactionContext,
  ): Promise<void>;
  removeMemberWithCleanup(
    orgId: string,
    userId: string,
    tx: TransactionContext,
  ): Promise<void>;
}


import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { ProjectPermission } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type {
  ProjectAccessRecord,
  ProjectColumnRecord,
  ProjectContributorRecord,
  ProjectRecord,
} from './project.types.js';

export interface CreateProjectData {
  organizationId: string;
  name: string;
  description: string | null;
  ownerId: string;
}

export interface UpdateProjectData {
  name?: string | undefined;
  description?: string | null | undefined;
}

export interface CreateColumnData {
  projectId: string;
  slug: string;
  name: string;
  isDefault: boolean;
  position: number;
}

export interface IProjectReader {
  findAccessForUser(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<ProjectAccessRecord | null>;
  listInOrganizationForUser(
    orgId: string,
    userId: string,
    includeAllInOrg: boolean,
  ): Promise<ProjectAccessRecord[]>;
  findMembers(projectId: string): Promise<{
    owner: AuthenticatedUser;
    ownerCreatedAt: Date;
    contributors: ProjectContributorRecord[];
  } | null>;
  isProjectMemberOrOwner(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<boolean>;
}

export interface IProjectWriter {
  create(data: CreateProjectData, tx?: TransactionContext): Promise<ProjectRecord>;
  update(
    projectId: string,
    data: UpdateProjectData,
    tx?: TransactionContext,
  ): Promise<ProjectRecord>;
  delete(projectId: string, tx?: TransactionContext): Promise<void>;
  ensureContributor(
    projectId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<void>;
  replaceContributorPermissions(
    projectId: string,
    userId: string,
    permissions: readonly ProjectPermission[],
    tx?: TransactionContext,
  ): Promise<void>;
  removeContributorWithCleanup(
    projectId: string,
    userId: string,
    tx: TransactionContext,
  ): Promise<void>;
}

export interface IColumnReader {
  findByProjectAndSlug(
    projectId: string,
    slug: string,
    tx?: TransactionContext,
  ): Promise<ProjectColumnRecord | null>;
  listByProject(projectId: string, tx?: TransactionContext): Promise<ProjectColumnRecord[]>;
  getNextPosition(projectId: string, tx?: TransactionContext): Promise<number>;
}

export interface IColumnWriter {
  create(data: CreateColumnData, tx?: TransactionContext): Promise<ProjectColumnRecord>;
  createMany(data: readonly CreateColumnData[], tx?: TransactionContext): Promise<ProjectColumnRecord[]>;
  /**
   * Blocks concurrent task inserts and moves into the column until the transaction ends.
   */
  lockById(columnId: string, tx: TransactionContext): Promise<void>;
  deleteById(columnId: string, tx?: TransactionContext): Promise<void>;
}

export interface IProjectTaskCleanupPort {
  moveTasksToColumn(
    fromColumnId: string,
    toColumnId: string,
    tx: TransactionContext,
  ): Promise<void>;
}


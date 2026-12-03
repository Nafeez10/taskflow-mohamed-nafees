import { describe, expect, it } from 'vitest';
import pino from 'pino';
import type { IUnitOfWork, TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import { AppError, ForbiddenError } from '../../shared/errors/app-error.js';
import type { OrgPermission } from '../../shared/rbac/permissions.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import { OrganizationAccessPolicy } from './organization-access.policy.js';
import { OrganizationFacade } from './organization.facade.js';
import type {
  CreateOrganizationData,
  IOrganizationReader,
  IOrganizationWriter,
  UpdateOrganizationData,
} from './organization.repository.interface.js';
import type {
  OrganizationAccessRecord,
  OrganizationMemberRecord,
  OrganizationRecord,
} from './organization.types.js';

const silentLogger = pino({ level: 'silent' });

class FakeUnitOfWork implements IUnitOfWork {
  public async runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return work({} as TransactionContext);
  }
}

class InMemoryOrgRepo implements IOrganizationReader, IOrganizationWriter {
  public orgs: OrganizationRecord[] = [];
  public members = new Map<string, OrganizationMemberRecord[]>();

  public async findById(id: string): Promise<OrganizationRecord | null> {
    return Promise.resolve(this.orgs.find((o) => o.id === id) ?? null);
  }

  public async slugExists(slug: string): Promise<boolean> {
    return Promise.resolve(this.orgs.some((o) => o.slug === slug));
  }

  public async findAccessForUser(
    orgId: string,
    userId: string,
  ): Promise<OrganizationAccessRecord | null> {
    const org = this.orgs.find((o) => o.id === orgId);
    if (!org) return Promise.resolve(null);
    const isOwner = org.ownerId === userId;
    const member = (this.members.get(orgId) ?? []).find((m) => m.user.id === userId);
    return Promise.resolve({
      organization: org,
      isOwner,
      isMember: isOwner || member !== undefined,
      permissions: member?.permissions ?? [],
    });
  }

  public async findAllAccessibleByUser(userId: string): Promise<OrganizationAccessRecord[]> {
    const list: OrganizationAccessRecord[] = [];
    for (const org of this.orgs) {
      const access = await this.findAccessForUser(org.id, userId);
      if (access && access.isMember) list.push(access);
    }
    return list;
  }

  public async findMembers(orgId: string): Promise<{
    owner: AuthenticatedUser;
    ownerCreatedAt: Date;
    members: OrganizationMemberRecord[];
  } | null> {
    const org = this.orgs.find((o) => o.id === orgId);
    if (!org) return Promise.resolve(null);
    return Promise.resolve({
      owner: {
        id: org.ownerId,
        name: 'Owner',
        username: 'owner',
        email: 'owner@example.com',
        emailVerifiedAt: new Date(),
        createdAt: org.createdAt,
      },
      ownerCreatedAt: org.createdAt,
      members: this.members.get(orgId) ?? [],
    });
  }

  public async searchMembers(): Promise<AuthenticatedUser[]> {
    return Promise.resolve([]);
  }

  public async create(data: CreateOrganizationData): Promise<OrganizationRecord> {
    const org: OrganizationRecord = {
      id: `org-${String(this.orgs.length + 1)}`,
      name: data.name,
      slug: data.slug,
      description: data.description,
      ownerId: data.ownerId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.orgs.push(org);
    return Promise.resolve(org);
  }

  public async update(id: string, data: UpdateOrganizationData): Promise<OrganizationRecord> {
    const org = this.orgs.find((o) => o.id === id);
    if (!org) throw new Error('missing');
    if (data.name !== undefined) org.name = data.name;
    if (data.description !== undefined) org.description = data.description;
    return Promise.resolve(org);
  }

  public async delete(id: string): Promise<void> {
    this.orgs = this.orgs.filter((o) => o.id !== id);
    await Promise.resolve();
  }

  public async ensureMember(orgId: string, userId: string): Promise<void> {
    const list = this.members.get(orgId) ?? [];
    if (!list.some((m) => m.user.id === userId)) {
      list.push({
        user: {
          id: userId,
          name: userId,
          username: userId,
          email: `${userId}@example.com`,
          emailVerifiedAt: new Date(),
          createdAt: new Date(),
        },
        joinedAt: new Date(),
        permissions: [],
      });
      this.members.set(orgId, list);
    }
    await Promise.resolve();
  }

  public async replaceMemberPermissions(
    orgId: string,
    userId: string,
    permissions: readonly OrgPermission[],
  ): Promise<void> {
    const list = this.members.get(orgId) ?? [];
    const target = list.find((m) => m.user.id === userId);
    if (target) {
      target.permissions = [...permissions];
    }
    await Promise.resolve();
  }

  public async removeMemberWithCleanup(orgId: string, userId: string): Promise<void> {
    const list = this.members.get(orgId) ?? [];
    this.members.set(
      orgId,
      list.filter((m) => m.user.id !== userId),
    );
    await Promise.resolve();
  }
}

describe('OrganizationFacade & RBAC Policy', () => {
  it('enforces RBAC presets, anti-escalation, and anti-self-lockout', async () => {
    const repo = new InMemoryOrgRepo();
    const policy = new OrganizationAccessPolicy(repo);
    const facade = new OrganizationFacade({
      unitOfWork: new FakeUnitOfWork(),
      orgReader: repo,
      orgWriter: repo,
      orgPolicy: policy,
      logger: silentLogger,
    });

    const org = await facade.createOrganization('owner-1', { name: 'Acme Corp' });
    await repo.ensureMember(org.id, 'member-a');
    await repo.ensureMember(org.id, 'member-b');

    // Non-admin member cannot update org or edit permissions
    await expect(
      facade.updateOrganization(org.id, 'member-a', { name: 'Hacked' }),
    ).rejects.toThrow(ForbiddenError);

    // Owner promotes member-a with ORG_MANAGE_MEMBERS only (not ORG_CREATE_PROJECT)
    const updatedA = await facade.updateMemberPermissions(org.id, 'owner-1', 'member-a', {
      permissions: ['ORG_MANAGE_MEMBERS'],
    });
    expect(updatedA.role_label).toBe('custom');
    expect(updatedA.permissions).toEqual(['ORG_MANAGE_MEMBERS']);

    // member-a cannot escalate member-b with ORG_CREATE_PROJECT because member-a lacks it
    await expect(
      facade.updateMemberPermissions(org.id, 'member-a', 'member-b', {
        permissions: ['ORG_CREATE_PROJECT'],
      }),
    ).rejects.toThrow(ForbiddenError);

    // member-a cannot strip their own ORG_MANAGE_MEMBERS
    await expect(
      facade.updateMemberPermissions(org.id, 'member-a', 'member-a', {
        permissions: [],
      }),
    ).rejects.toThrow(AppError);

    // Owner cannot be modified
    await expect(
      facade.updateMemberPermissions(org.id, 'member-a', 'owner-1', {
        preset: 'MEMBER',
      }),
    ).rejects.toThrow(AppError);
  });
});


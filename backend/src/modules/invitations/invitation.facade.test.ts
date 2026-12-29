import { describe, expect, it, vi } from 'vitest';
import type { IUnitOfWork, TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { IEmailSender } from '../../shared/email/email-sender.interface.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type { IOrganizationWriter } from '../organizations/index.js';
import { ProjectAccessPolicy, type IProjectReader, type IProjectWriter } from '../projects/index.js';
import type { IUserReader } from '../users/index.js';
import { InvitationFacade } from './invitation.facade.js';
import type {
  CreateInvitationData,
  IInvitationReader,
  IInvitationWriter,
} from './invitation.repository.interface.js';
import type { InvitationRecord } from './invitation.types.js';

class FakeUnitOfWork implements IUnitOfWork {
  public async runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return work({} as TransactionContext);
  }
}

describe('InvitationFacade', () => {
  it('sends invite via emailSender, verifies, rejects email mismatch, and accepts into org + project', async () => {
    const invites: InvitationRecord[] = [];
    const sendSpy = vi.fn<IEmailSender['sendProjectInvite']>(() => Promise.resolve());
    const ensureOrgMemberSpy = vi.fn(() => Promise.resolve());
    const ensureContribSpy = vi.fn(() => Promise.resolve());
    const replacePermsSpy = vi.fn(() => Promise.resolve());

    const invReader: IInvitationReader = {
      findById: (id: string) => Promise.resolve(invites.find((i) => i.id === id) ?? null),
      findByTokenHash: (hash: string) =>
        Promise.resolve(invites.find((i) => i.tokenHash === hash) ?? null),
      findPendingByProjectAndEmail: (projectId: string, email: string) =>
        Promise.resolve(
          invites.find(
            (i) =>
              i.projectId === projectId &&
              i.inviteeEmail === email.toLowerCase() &&
              i.status === 'PENDING',
          ) ?? null,
        ),
      listPendingByProject: () => Promise.resolve([]),
      listPendingByEmail: () => Promise.resolve([]),
    };

    const invWriter: IInvitationWriter = {
      create: (data: CreateInvitationData) => {
        const rec: InvitationRecord = {
          id: 'inv-1',
          projectId: data.projectId,
          invitedById: data.invitedById,
          inviteeEmail: data.inviteeEmail,
          tokenHash: data.tokenHash,
          initialPreset: data.initialPreset,
          status: 'PENDING',
          expiresAt: data.expiresAt,
          acceptedAt: null,
          createdAt: new Date(),
          project: {
            id: 'proj-1',
            name: 'Apollo',
            ownerId: 'owner-1',
            organization: {
              id: 'org-1',
              name: 'Acme',
              slug: 'acme',
              ownerId: 'owner-1',
            },
          },
          invitedBy: {
            id: 'owner-1',
            name: 'Owner',
            email: 'owner@example.com',
          },
        };
        invites.push(rec);
        return Promise.resolve(rec);
      },
      closeIfPending: (id: string, status) => {
        const found = invites.find((i) => i.id === id && i.status === 'PENDING');
        if (found) found.status = status;
        return Promise.resolve(found !== undefined);
      },
      refreshToken: () => Promise.reject(new Error('unused')),
    };

    const projectReader: Pick<IProjectReader, 'findAccessForUser'> = {
      findAccessForUser: (projectId: string, userId: string) =>
        Promise.resolve({
          project: {
            id: projectId,
            organizationId: 'org-1',
            orgOwnerId: 'owner-1',
            name: 'Apollo',
            description: null,
            ownerId: 'owner-1',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          isProjectOwner: userId === 'owner-1',
          isOrgOwner: userId === 'owner-1',
          isContributor: false,
          permissions: [],
          columns: [],
          contributorIds: [],
        }),
    };

    const emailSender: IEmailSender = {
      sendProjectInvite: sendSpy,
      sendEmailVerification: vi.fn(() => Promise.resolve()),
      sendPasswordReset: vi.fn(() => Promise.resolve()),
    };
    const orgWriter: Pick<IOrganizationWriter, 'ensureMember'> = {
      ensureMember: ensureOrgMemberSpy,
    };
    const projectWriter: Pick<IProjectWriter, 'ensureContributor' | 'replaceContributorPermissions'> =
      {
        ensureContributor: ensureContribSpy,
        replaceContributorPermissions: replacePermsSpy,
      };
    const userReader: Pick<IUserReader, 'findByEmail' | 'existsByEmail'> = {
      findByEmail: () => Promise.resolve(null),
      existsByEmail: () => Promise.resolve(false),
    };

    const facade = new InvitationFacade({
      unitOfWork: new FakeUnitOfWork(),
      invitationReader: invReader,
      invitationWriter: invWriter,
      projectPolicy: new ProjectAccessPolicy(projectReader as IProjectReader),
      projectWriter: projectWriter as IProjectWriter,
      orgWriter: orgWriter as IOrganizationWriter,
      userReader: userReader as IUserReader,
      emailSender,
      frontendUrl: 'http://localhost:5173',
      invitationTtlDays: 7,
    });

    const ownerUser: AuthenticatedUser = {
      id: 'owner-1',
      name: 'Owner',
      username: 'owner',
      email: 'owner@example.com',
      emailVerifiedAt: new Date(),
      createdAt: new Date(),
    };

    await facade.createInvitation('proj-1', ownerUser, {
      email: 'newdev@example.com',
      preset: 'EDITOR',
    });

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const callArg = sendSpy.mock.calls[0]?.[0];
    expect(callArg).toBeDefined();
    const token = new URL(callArg?.acceptUrl ?? '').searchParams.get('token') ?? '';
    expect(token.length).toBeGreaterThan(20);

    const verified = await facade.verifyByToken(token);
    expect(verified.account_exists).toBe(false);
    expect(verified.project_name).toBe('Apollo');

    // Wrong email cannot accept
    const wrongUser: AuthenticatedUser = {
      id: 'user-other',
      name: 'Other',
      username: 'other',
      email: 'other@example.com',
      emailVerifiedAt: new Date(),
      createdAt: new Date(),
    };
    await expect(facade.acceptByToken(token, wrongUser)).rejects.toThrow(ForbiddenError);

    // Matching email accepts cleanly into org & project
    const matchingUser: AuthenticatedUser = {
      id: 'user-new',
      name: 'New Dev',
      username: 'newdev',
      email: 'newdev@example.com',
      emailVerifiedAt: new Date(),
      createdAt: new Date(),
    };
    const accepted = await facade.acceptByToken(token, matchingUser);
    expect(accepted.organization.id).toBe('org-1');
    expect(accepted.project.id).toBe('proj-1');
    expect(ensureOrgMemberSpy).toHaveBeenCalledWith('org-1', 'user-new', expect.anything());
    expect(ensureContribSpy).toHaveBeenCalledWith('proj-1', 'user-new', expect.anything());
    expect(replacePermsSpy).toHaveBeenCalledTimes(1);
  });
});

import type { InvitationStatus, Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type {
  CreateInvitationData,
  IInvitationReader,
  IInvitationWriter,
} from './invitation.repository.interface.js';
import type { InvitationRecord } from './invitation.types.js';

const invitationInclude = {
  project: {
    select: {
      id: true,
      name: true,
      ownerId: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          ownerId: true,
        },
      },
    },
  },
  invitedBy: {
    select: {
      id: true,
      name: true,
      email: true,
    },
  },
} satisfies Prisma.ProjectInvitationInclude;

export class PrismaInvitationRepository implements IInvitationReader, IInvitationWriter {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async findById(
    id: string,
    tx?: TransactionContext,
  ): Promise<InvitationRecord | null> {
    return this.client(tx).projectInvitation.findUnique({
      where: { id },
      include: invitationInclude,
    });
  }

  public async findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<InvitationRecord | null> {
    return this.client(tx).projectInvitation.findUnique({
      where: { tokenHash },
      include: invitationInclude,
    });
  }

  public async findPendingByProjectAndEmail(
    projectId: string,
    email: string,
    tx?: TransactionContext,
  ): Promise<InvitationRecord | null> {
    return this.client(tx).projectInvitation.findFirst({
      where: {
        projectId,
        inviteeEmail: email.trim().toLowerCase(),
        status: 'PENDING',
      },
      include: invitationInclude,
    });
  }

  public async listPendingByProject(projectId: string): Promise<InvitationRecord[]> {
    return this.db.projectInvitation.findMany({
      where: {
        projectId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: invitationInclude,
    });
  }

  public async listPendingByEmail(email: string): Promise<InvitationRecord[]> {
    return this.db.projectInvitation.findMany({
      where: {
        inviteeEmail: email.trim().toLowerCase(),
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: invitationInclude,
    });
  }

  public async create(
    data: CreateInvitationData,
    tx?: TransactionContext,
  ): Promise<InvitationRecord> {
    return this.client(tx).projectInvitation.create({
      data: {
        projectId: data.projectId,
        invitedById: data.invitedById,
        inviteeEmail: data.inviteeEmail.trim().toLowerCase(),
        tokenHash: data.tokenHash,
        initialPreset: data.initialPreset,
        expiresAt: data.expiresAt,
      },
      include: invitationInclude,
    });
  }

  public async closeIfPending(
    id: string,
    status: Exclude<InvitationStatus, 'PENDING'>,
    acceptedAt?: Date,
    tx?: TransactionContext,
  ): Promise<boolean> {
    const updated = await this.client(tx).projectInvitation.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status,
        ...(acceptedAt !== undefined ? { acceptedAt } : {}),
      },
    });
    return updated.count === 1;
  }

  public async refreshToken(
    id: string,
    tokenHash: string,
    expiresAt: Date,
    tx?: TransactionContext,
  ): Promise<InvitationRecord> {
    return this.client(tx).projectInvitation.update({
      where: { id },
      data: { tokenHash, expiresAt },
      include: invitationInclude,
    });
  }
}


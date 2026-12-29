import type { InvitationStatus, ProjectRolePreset } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { InvitationRecord } from './invitation.types.js';

export interface CreateInvitationData {
  projectId: string;
  invitedById: string;
  inviteeEmail: string;
  tokenHash: string;
  initialPreset: ProjectRolePreset;
  expiresAt: Date;
}

export interface IInvitationReader {
  findById(id: string, tx?: TransactionContext): Promise<InvitationRecord | null>;
  findByTokenHash(tokenHash: string, tx?: TransactionContext): Promise<InvitationRecord | null>;
  findPendingByProjectAndEmail(
    projectId: string,
    email: string,
    tx?: TransactionContext,
  ): Promise<InvitationRecord | null>;
  listPendingByProject(projectId: string): Promise<InvitationRecord[]>;
  listPendingByEmail(email: string): Promise<InvitationRecord[]>;
}

export interface IInvitationWriter {
  create(data: CreateInvitationData, tx?: TransactionContext): Promise<InvitationRecord>;
  /**
   * Atomically moves a PENDING invitation to a final status; returns false if it was not PENDING.
   */
  closeIfPending(
    id: string,
    status: Exclude<InvitationStatus, 'PENDING'>,
    acceptedAt?: Date,
    tx?: TransactionContext,
  ): Promise<boolean>;
  refreshToken(
    id: string,
    tokenHash: string,
    expiresAt: Date,
    tx?: TransactionContext,
  ): Promise<InvitationRecord>;
}


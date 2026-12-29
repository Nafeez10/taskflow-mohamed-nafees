import type { IUnitOfWork } from '../../shared/database/unit-of-work.interface.js';
import type { IEmailSender } from '../../shared/email/email-sender.interface.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import {
  PROJECT_PRESET_PERMISSIONS,
  resolveProjectRoleLabel,
} from '../../shared/rbac/permissions.js';
import { generateOpaqueToken, sha256Hex } from '../../shared/security/crypto-hasher.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type { IOrganizationWriter } from '../organizations/index.js';
import { type ProjectAccessPolicy, type IProjectWriter } from '../projects/index.js';
import type { IUserReader } from '../users/index.js';
import { InvitationMapper } from './invitation.mapper.js';
import type {
  IInvitationReader,
  IInvitationWriter,
} from './invitation.repository.interface.js';
import type {
  AcceptInvitationResultDto,
  InvitationRecord,
  MyInvitationDto,
  ProjectInvitationDto,
  VerifyInvitationDto,
} from './invitation.types.js';
import type { CreateInvitationInput } from './invitation.validator.js';

export interface InvitationFacadeDeps {
  unitOfWork: IUnitOfWork;
  invitationReader: IInvitationReader;
  invitationWriter: IInvitationWriter;
  projectPolicy: ProjectAccessPolicy;
  projectWriter: IProjectWriter;
  orgWriter: IOrganizationWriter;
  userReader: IUserReader;
  emailSender: IEmailSender;
  frontendUrl: string;
  invitationTtlDays: number;
}

export class InvitationFacade {
  public constructor(private readonly deps: InvitationFacadeDeps) {}

  private nextExpiry(): Date {
    return new Date(Date.now() + this.deps.invitationTtlDays * 24 * 60 * 60 * 1000);
  }

  private buildAcceptUrl(rawToken: string): string {
    const base = this.deps.frontendUrl.replace(/\/+$/, '');
    return `${base}/invites/accept?token=${encodeURIComponent(rawToken)}`;
  }

  private assertInvitationUsable(inv: InvitationRecord): void {
    if (inv.status === 'REVOKED') {
      throw new AppError(400, 'invite_revoked', 'This invitation has been revoked');
    }
    if (inv.status === 'ACCEPTED') {
      throw new AppError(400, 'invite_already_accepted', 'This invitation was already accepted');
    }
    if (inv.status === 'EXPIRED' || inv.expiresAt.getTime() <= Date.now()) {
      throw new AppError(400, 'invite_expired', 'This invitation has expired');
    }
  }

  private async completeAcceptance(
    inv: InvitationRecord,
    currentUser: AuthenticatedUser,
  ): Promise<AcceptInvitationResultDto> {
    this.assertInvitationUsable(inv);

    if (currentUser.email.toLowerCase() !== inv.inviteeEmail.toLowerCase()) {
      throw new ForbiddenError(
        `This invitation was sent to ${inv.inviteeEmail}. Sign in with that email to accept.`,
        'email_mismatch',
      );
    }

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const accepted = await this.deps.invitationWriter.closeIfPending(
        inv.id,
        'ACCEPTED',
        new Date(),
        tx,
      );
      if (!accepted) {
        // Closed since it was read: report what it became.
        const current = await this.deps.invitationReader.findById(inv.id, tx);
        if (current) this.assertInvitationUsable(current);
        throw new NotFoundError('Invitation not found');
      }

      if (currentUser.id !== inv.project.organization.ownerId) {
        await this.deps.orgWriter.ensureMember(inv.project.organization.id, currentUser.id, tx);
      }

      if (
        currentUser.id !== inv.project.ownerId &&
        currentUser.id !== inv.project.organization.ownerId
      ) {
        await this.deps.projectWriter.ensureContributor(inv.project.id, currentUser.id, tx);
        await this.deps.projectWriter.replaceContributorPermissions(
          inv.project.id,
          currentUser.id,
          PROJECT_PRESET_PERMISSIONS[inv.initialPreset],
          tx,
        );
      }
    });

    return InvitationMapper.toAcceptResultDto(inv);
  }

  public async listProjectInvitations(
    projectId: string,
    actorUserId: string,
  ): Promise<ProjectInvitationDto[]> {
    await this.deps.projectPolicy.assertPermission(
      projectId,
      actorUserId,
      'PROJECT_MANAGE_MEMBERS',
    );
    const items = await this.deps.invitationReader.listPendingByProject(projectId);
    return items.map((inv) => InvitationMapper.toProjectDto(inv));
  }

  public async createInvitation(
    projectId: string,
    actorUser: AuthenticatedUser,
    input: CreateInvitationInput,
  ): Promise<ProjectInvitationDto> {
    const actorAccess = await this.deps.projectPolicy.assertPermission(
      projectId,
      actorUser.id,
      'PROJECT_MANAGE_MEMBERS',
    );

    // Privilege escalation guard: non-owners cannot invite with permissions they do not hold.
    if (!this.deps.projectPolicy.isEffectiveOwner(actorAccess)) {
      const actorPerms = this.deps.projectPolicy.getEffectivePermissions(actorAccess);
      const presetPerms = PROJECT_PRESET_PERMISSIONS[input.preset];
      for (const perm of presetPerms) {
        if (!actorPerms.has(perm)) {
          throw new ForbiddenError(
            `Cannot invite contributor with permission ${perm} that you do not hold`,
            'privilege_escalation_denied',
          );
        }
      }
    }

    const email = input.email.trim().toLowerCase();
    const existingUser = await this.deps.userReader.findByEmail(email);
    if (existingUser) {
      if (
        existingUser.id === actorAccess.project.ownerId ||
        existingUser.id === actorAccess.project.orgOwnerId
      ) {
        throw new AppError(
          400,
          'already_owner',
          'This person is already the project or organization owner',
        );
      }
      if (actorAccess.contributorIds.includes(existingUser.id)) {
        throw new AppError(
          400,
          'already_contributor',
          'This person is already a contributor on this project',
        );
      }
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = this.nextExpiry();

    const created = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const pending = await this.deps.invitationReader.findPendingByProjectAndEmail(
        projectId,
        email,
        tx,
      );
      if (pending) {
        if (pending.expiresAt.getTime() > Date.now()) {
          throw new ConflictError(
            'An active invitation is already pending for this email',
            'already_invited',
          );
        }
        await this.deps.invitationWriter.closeIfPending(pending.id, 'EXPIRED', undefined, tx);
      }

      return this.deps.invitationWriter.create(
        {
          projectId,
          invitedById: actorUser.id,
          inviteeEmail: email,
          tokenHash,
          initialPreset: input.preset,
          expiresAt,
        },
        tx,
      );
    });

    await this.deps.emailSender.sendProjectInvite({
      toEmail: email,
      inviterName: actorUser.name,
      organizationName: created.project.organization.name,
      projectName: created.project.name,
      roleLabel: resolveProjectRoleLabel(false, PROJECT_PRESET_PERMISSIONS[created.initialPreset]),
      acceptUrl: this.buildAcceptUrl(rawToken),
      expiresAt: created.expiresAt,
    });

    return InvitationMapper.toProjectDto(created);
  }

  public async resendInvitation(
    projectId: string,
    invitationId: string,
    actorUser: AuthenticatedUser,
  ): Promise<ProjectInvitationDto> {
    await this.deps.projectPolicy.assertPermission(
      projectId,
      actorUser.id,
      'PROJECT_MANAGE_MEMBERS',
    );

    const existing = await this.deps.invitationReader.findById(invitationId);
    if (!existing || existing.projectId !== projectId) {
      throw new NotFoundError('Invitation not found');
    }
    if (existing.status !== 'PENDING') {
      throw new AppError(400, 'validation failed', 'Only pending invitations can be resent');
    }

    const rawToken = generateOpaqueToken(32);
    const updated = await this.deps.invitationWriter.refreshToken(
      invitationId,
      sha256Hex(rawToken),
      this.nextExpiry(),
    );

    await this.deps.emailSender.sendProjectInvite({
      toEmail: updated.inviteeEmail,
      inviterName: actorUser.name,
      organizationName: updated.project.organization.name,
      projectName: updated.project.name,
      roleLabel: resolveProjectRoleLabel(false, PROJECT_PRESET_PERMISSIONS[updated.initialPreset]),
      acceptUrl: this.buildAcceptUrl(rawToken),
      expiresAt: updated.expiresAt,
    });

    return InvitationMapper.toProjectDto(updated);
  }

  public async revokeInvitation(
    projectId: string,
    invitationId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.deps.projectPolicy.assertPermission(
      projectId,
      actorUserId,
      'PROJECT_MANAGE_MEMBERS',
    );

    const existing = await this.deps.invitationReader.findById(invitationId);
    if (!existing || existing.projectId !== projectId) {
      throw new NotFoundError('Invitation not found');
    }

    await this.deps.invitationWriter.closeIfPending(invitationId, 'REVOKED');
  }

  public async verifyByToken(rawToken: string): Promise<VerifyInvitationDto> {
    const inv = await this.deps.invitationReader.findByTokenHash(sha256Hex(rawToken));
    if (!inv) {
      throw new NotFoundError('Invitation not found');
    }

    this.assertInvitationUsable(inv);
    const accountExists = await this.deps.userReader.existsByEmail(inv.inviteeEmail);
    return InvitationMapper.toVerifyDto(inv, accountExists);
  }

  public async listMyInvitations(currentUser: AuthenticatedUser): Promise<MyInvitationDto[]> {
    const items = await this.deps.invitationReader.listPendingByEmail(currentUser.email);
    return items.map((inv) => InvitationMapper.toMyDto(inv));
  }

  public async acceptByToken(
    rawToken: string,
    currentUser: AuthenticatedUser,
  ): Promise<AcceptInvitationResultDto> {
    const inv = await this.deps.invitationReader.findByTokenHash(sha256Hex(rawToken));
    if (!inv) {
      throw new NotFoundError('Invitation not found');
    }
    return this.completeAcceptance(inv, currentUser);
  }

  public async acceptById(
    invitationId: string,
    currentUser: AuthenticatedUser,
  ): Promise<AcceptInvitationResultDto> {
    const inv = await this.deps.invitationReader.findById(invitationId);
    if (!inv) {
      throw new NotFoundError('Invitation not found');
    }
    return this.completeAcceptance(inv, currentUser);
  }

  public async declineById(
    invitationId: string,
    currentUser: AuthenticatedUser,
  ): Promise<void> {
    const inv = await this.deps.invitationReader.findById(invitationId);
    if (!inv) {
      throw new NotFoundError('Invitation not found');
    }
    if (inv.inviteeEmail.toLowerCase() !== currentUser.email.toLowerCase()) {
      throw new ForbiddenError('Cannot decline an invitation sent to another email');
    }
    if (inv.status === 'PENDING') {
      await this.deps.invitationWriter.closeIfPending(invitationId, 'REVOKED');
    }
  }
}

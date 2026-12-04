import type { Logger } from 'pino';
import type {
  EmailVerificationPayload,
  IEmailSender,
  PasswordResetEmailPayload,
  ProjectInviteEmailPayload,
} from '../../shared/email/email-sender.interface.js';

export class ConsoleEmailSender implements IEmailSender {
  public constructor(private readonly log: Logger) {}

  public async sendProjectInvite(payload: ProjectInviteEmailPayload): Promise<void> {
    this.log.info(
      {
        emailProvider: 'console',
        toEmail: payload.toEmail,
        inviterName: payload.inviterName,
        organizationName: payload.organizationName,
        projectName: payload.projectName,
        roleLabel: payload.roleLabel,
        acceptUrl: payload.acceptUrl,
        expiresAt: payload.expiresAt.toISOString(),
      },
      'Project contributor invitation email dispatched (console fallback)',
    );
    await Promise.resolve();
  }

  public async sendEmailVerification(payload: EmailVerificationPayload): Promise<void> {
    this.log.info(
      {
        emailProvider: 'console',
        toEmail: payload.toEmail,
        recipientName: payload.recipientName,
        verifyUrl: payload.verifyUrl,
        expiresAt: payload.expiresAt.toISOString(),
      },
      'Account email verification link dispatched (console fallback)',
    );
    await Promise.resolve();
  }

  public async sendPasswordReset(payload: PasswordResetEmailPayload): Promise<void> {
    this.log.info(
      {
        emailProvider: 'console',
        toEmail: payload.toEmail,
        recipientName: payload.recipientName,
        resetUrl: payload.resetUrl,
        expiresAt: payload.expiresAt.toISOString(),
      },
      'Password reset link dispatched (console fallback)',
    );
    await Promise.resolve();
  }
}

import Mailjet, { type Client, type SendEmailV3_1 } from 'node-mailjet';
import type { Logger } from 'pino';
import type {
  EmailVerificationPayload,
  IEmailSender,
  PasswordResetEmailPayload,
  ProjectInviteEmailPayload,
} from '../../shared/email/email-sender.interface.js';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface MailjetConfig {
  apiKey: string;
  secretKey: string;
  fromEmail: string;
  fromName: string;
}

export class MailjetEmailSender implements IEmailSender {
  private readonly client: Client;

  public constructor(
    private readonly config: MailjetConfig,
    private readonly log: Logger,
  ) {
    this.client = Mailjet.apiConnect(config.apiKey, config.secretKey);
  }

  public async sendProjectInvite(payload: ProjectInviteEmailPayload): Promise<void> {
    const safeInviter = escapeHtml(payload.inviterName);
    const safeOrg = escapeHtml(payload.organizationName);
    const safeProject = escapeHtml(payload.projectName);
    const safeRole = escapeHtml(payload.roleLabel);
    const safeUrl = escapeHtml(payload.acceptUrl);

    const body: SendEmailV3_1.Body = {
      Messages: [
        {
          From: {
            Email: this.config.fromEmail,
            Name: this.config.fromName,
          },
          To: [{ Email: payload.toEmail }],
          Subject: `${payload.inviterName} invited you to ${payload.projectName} on TaskFlow`,
          TextPart: [
            `Hi,`,
            ``,
            `${payload.inviterName} invited you to join "${payload.projectName}" in "${payload.organizationName}" as ${payload.roleLabel}.`,
            `Accept your invitation here: ${payload.acceptUrl}`,
            ``,
            `This invitation expires on ${payload.expiresAt.toUTCString()}.`,
          ].join('\n'),
          HTMLPart: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
              <h2 style="margin: 0 0 12px;">You're invited to TaskFlow</h2>
              <p style="color: #444; line-height: 1.5;">
                <strong>${safeInviter}</strong> invited you to collaborate on
                <strong>${safeProject}</strong> inside <strong>${safeOrg}</strong>
                as <strong>${safeRole}</strong>.
              </p>
              <p style="margin: 24px 0;">
                <a href="${safeUrl}" style="background: #111827; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">
                  Accept Invitation
                </a>
              </p>
              <p style="color: #666; font-size: 12px;">
                Or paste this link into your browser: ${safeUrl}
              </p>
              <p style="color: #888; font-size: 12px;">
                Expires: ${escapeHtml(payload.expiresAt.toUTCString())}
              </p>
            </div>
          `,
        },
      ],
    };

    await this.client
      .post('send', { version: 'v3.1' })
      .request<SendEmailV3_1.Response>(body);

    this.log.info(
      {
        emailProvider: 'mailjet',
        toEmail: payload.toEmail,
        projectName: payload.projectName,
      },
      'Project contributor invitation email sent via Mailjet',
    );
  }

  public async sendEmailVerification(payload: EmailVerificationPayload): Promise<void> {
    const safeName = escapeHtml(payload.recipientName);
    const safeUrl = escapeHtml(payload.verifyUrl);

    const body: SendEmailV3_1.Body = {
      Messages: [
        {
          From: {
            Email: this.config.fromEmail,
            Name: this.config.fromName,
          },
          To: [{ Email: payload.toEmail, Name: payload.recipientName }],
          Subject: 'Verify your TaskFlow email address',
          TextPart: [
            `Hi ${payload.recipientName},`,
            ``,
            `Welcome to TaskFlow! Please verify your email address by opening this link:`,
            payload.verifyUrl,
            ``,
            `This link expires on ${payload.expiresAt.toUTCString()}.`,
          ].join('\n'),
          HTMLPart: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
              <h2 style="margin: 0 0 12px;">Verify your email address</h2>
              <p style="color: #444; line-height: 1.5;">
                Hi <strong>${safeName}</strong>, thanks for signing up for TaskFlow!
                Click the button below to verify your email and activate your workspace.
              </p>
              <p style="margin: 24px 0;">
                <a href="${safeUrl}" style="background: #111827; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">
                  Verify Email
                </a>
              </p>
              <p style="color: #666; font-size: 12px;">
                Or paste this link into your browser: ${safeUrl}
              </p>
              <p style="color: #888; font-size: 12px;">
                Expires: ${escapeHtml(payload.expiresAt.toUTCString())}
              </p>
            </div>
          `,
        },
      ],
    };

    await this.client
      .post('send', { version: 'v3.1' })
      .request<SendEmailV3_1.Response>(body);

    this.log.info(
      {
        emailProvider: 'mailjet',
        toEmail: payload.toEmail,
      },
      'Account email verification link sent via Mailjet',
    );
  }

  public async sendPasswordReset(payload: PasswordResetEmailPayload): Promise<void> {
    const safeName = escapeHtml(payload.recipientName);
    const safeUrl = escapeHtml(payload.resetUrl);

    const body: SendEmailV3_1.Body = {
      Messages: [
        {
          From: {
            Email: this.config.fromEmail,
            Name: this.config.fromName,
          },
          To: [{ Email: payload.toEmail, Name: payload.recipientName }],
          Subject: 'Reset your TaskSetter password',
          TextPart: [
            `Hi ${payload.recipientName},`,
            ``,
            `We received a request to reset your TaskSetter password. Open this link to choose a new password:`,
            payload.resetUrl,
            ``,
            `This link expires on ${payload.expiresAt.toUTCString()}. If you didn't request this, you can safely ignore this email.`,
          ].join('\n'),
          HTMLPart: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
              <h2 style="margin: 0 0 12px;">Reset your password</h2>
              <p style="color: #444; line-height: 1.5;">
                Hi <strong>${safeName}</strong>, we received a request to reset your TaskSetter password.
                Click the button below to choose a new password.
              </p>
              <p style="margin: 24px 0;">
                <a href="${safeUrl}" style="background: #111827; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">
                  Reset Password
                </a>
              </p>
              <p style="color: #666; font-size: 12px;">
                Or paste this link into your browser: ${safeUrl}
              </p>
              <p style="color: #888; font-size: 12px;">
                Expires: ${escapeHtml(payload.expiresAt.toUTCString())}. If you didn't request this, ignore this email.
              </p>
            </div>
          `,
        },
      ],
    };

    await this.client
      .post('send', { version: 'v3.1' })
      .request<SendEmailV3_1.Response>(body);

    this.log.info(
      {
        emailProvider: 'mailjet',
        toEmail: payload.toEmail,
      },
      'Password reset link sent via Mailjet',
    );
  }
}


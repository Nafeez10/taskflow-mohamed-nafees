export interface ProjectInviteEmailPayload {
  toEmail: string;
  inviterName: string;
  organizationName: string;
  projectName: string;
  roleLabel: string;
  acceptUrl: string;
  expiresAt: Date;
}

export interface EmailVerificationPayload {
  toEmail: string;
  recipientName: string;
  verifyUrl: string;
  expiresAt: Date;
}

export interface PasswordResetEmailPayload {
  toEmail: string;
  recipientName: string;
  resetUrl: string;
  expiresAt: Date;
}

export interface IEmailSender {
  sendProjectInvite(payload: ProjectInviteEmailPayload): Promise<void>;
  sendEmailVerification(payload: EmailVerificationPayload): Promise<void>;
  sendPasswordReset(payload: PasswordResetEmailPayload): Promise<void>;
}


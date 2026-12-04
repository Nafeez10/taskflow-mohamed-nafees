export type ErrorCode =
  | 'validation failed'
  | 'unauthorized'
  | 'forbidden'
  | 'not found'
  | 'conflict'
  | 'no_account'
  | 'already_owner'
  | 'already_contributor'
  | 'already_invited'
  | 'cannot_delete_default'
  | 'cannot_modify_owner'
  | 'cannot_revoke_own_admin'
  | 'privilege_escalation_denied'
  | 'invite_expired'
  | 'invite_revoked'
  | 'invite_already_accepted'
  | 'email_mismatch'
  | 'email_not_verified'
  | 'verification_token_expired'
  | 'verification_token_used'
  | 'verification_token_superseded'
  | 'reset_token_expired'
  | 'reset_token_used'
  | 'reset_token_superseded'
  | 'resend_cooldown'
  | 'csrf_rejected'
  | 'rate_limited'
  | 'internal_error';

export type FieldErrors = Record<string, string>;

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly fields: FieldErrors | undefined;

  public constructor(
    statusCode: number,
    code: ErrorCode,
    message?: string,
    fields?: FieldErrors,
  ) {
    super(message ?? code);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  public constructor(fields: FieldErrors, message = 'Validation failed') {
    super(400, 'validation failed', message, fields);
  }
}

export class UnauthorizedError extends AppError {
  public constructor(message = 'Authentication required') {
    super(401, 'unauthorized', message);
  }
}

export class ForbiddenError extends AppError {
  public constructor(message = 'Forbidden', code: ErrorCode = 'forbidden') {
    super(403, code, message);
  }
}

export class NotFoundError extends AppError {
  public constructor(message = 'Resource not found', code: ErrorCode = 'not found') {
    super(404, code, message);
  }
}

export class ConflictError extends AppError {
  public constructor(message: string, code: ErrorCode = 'conflict', fields?: FieldErrors) {
    super(409, code, message, fields);
  }
}


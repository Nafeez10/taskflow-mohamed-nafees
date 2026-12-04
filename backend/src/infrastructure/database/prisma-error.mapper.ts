import { Prisma } from '@prisma/client';
import { AppError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';

export function mapPrismaError(err: unknown): AppError | null {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) {
    return null;
  }

  switch (err.code) {
    case 'P2002': {
      const target = Array.isArray(err.meta?.target)
        ? err.meta.target.map((item) => String(item))
        : [];
      const firstField = target[0] ?? 'resource';
      return new ConflictError('Duplicate value violates unique constraint', 'validation failed', {
        [firstField]: 'already in use',
      });
    }
    case 'P2003':
      return new AppError(400, 'validation failed', 'Referenced resource does not exist');
    case 'P2004':
      return new AppError(400, 'validation failed', 'Value violates database constraint');
    case 'P2025':
      return new NotFoundError('Requested record was not found');
    default:
      return null;
  }
}


import type { Prisma } from '@prisma/client';

export type TransactionContext = Prisma.TransactionClient;

export interface IUnitOfWork {
  runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T>;
}


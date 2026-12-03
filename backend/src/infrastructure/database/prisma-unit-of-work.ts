import type { PrismaClient } from '@prisma/client';
import type { IUnitOfWork, TransactionContext } from '../../shared/database/unit-of-work.interface.js';

export class PrismaUnitOfWork implements IUnitOfWork {
  public constructor(private readonly db: PrismaClient) {}

  public async runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return this.db.$transaction(async (tx) => work(tx));
  }
}


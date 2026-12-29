import type { PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type {
  CreateColumnData,
  IColumnReader,
  IColumnWriter,
} from './project.repository.interface.js';
import type { ProjectColumnRecord } from './project.types.js';

export class PrismaColumnRepository implements IColumnReader, IColumnWriter {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async findByProjectAndSlug(
    projectId: string,
    slug: string,
    tx?: TransactionContext,
  ): Promise<ProjectColumnRecord | null> {
    return this.client(tx).projectColumn.findUnique({
      where: {
        projectId_slug: { projectId, slug },
      },
    });
  }

  public async listByProject(
    projectId: string,
    tx?: TransactionContext,
  ): Promise<ProjectColumnRecord[]> {
    return this.client(tx).projectColumn.findMany({
      where: { projectId },
      orderBy: { position: 'asc' },
    });
  }

  public async getNextPosition(projectId: string, tx?: TransactionContext): Promise<number> {
    const agg = await this.client(tx).projectColumn.aggregate({
      where: { projectId },
      _max: { position: true },
    });
    return (agg._max.position ?? -1) + 1;
  }

  public async create(
    data: CreateColumnData,
    tx?: TransactionContext,
  ): Promise<ProjectColumnRecord> {
    return this.client(tx).projectColumn.create({
      data: {
        projectId: data.projectId,
        slug: data.slug,
        name: data.name,
        isDefault: data.isDefault,
        position: data.position,
      },
    });
  }

  public async createMany(
    data: readonly CreateColumnData[],
    tx?: TransactionContext,
  ): Promise<ProjectColumnRecord[]> {
    const db = this.client(tx);
    await db.projectColumn.createMany({
      data: data.map((c) => ({
        projectId: c.projectId,
        slug: c.slug,
        name: c.name,
        isDefault: c.isDefault,
        position: c.position,
      })),
    });

    const first = data[0];
    if (!first) return [];
    return this.listByProject(first.projectId, tx);
  }

  public async lockById(columnId: string, tx: TransactionContext): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM "project_columns" WHERE "id" = ${columnId}::uuid FOR UPDATE`;
  }

  public async deleteById(columnId: string, tx?: TransactionContext): Promise<void> {
    await this.client(tx).projectColumn.delete({
      where: { id: columnId },
    });
  }
}


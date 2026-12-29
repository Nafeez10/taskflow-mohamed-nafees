import pg from 'pg';
import { DATABASE_URL } from './env.js';
import type { Json } from './http.js';

// DATE columns as plain text: the driver would otherwise turn them into local-time Dates.
pg.types.setTypeParser(1082, (v) => v);

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 6, allowExitOnIdle: true });
/** Separate, so that tests holding locks cannot starve the queries that would let them finish. */
const lockPool = new pg.Pool({ connectionString: DATABASE_URL, max: 4, allowExitOnIdle: true });

export async function q(sql: string, params: unknown[] = []): Promise<Json[]> {
  return (await pool.query(sql, params)).rows;
}

/** Exactly one row. */
export async function one(sql: string, params: unknown[] = []): Promise<Json> {
  const rows = await q(sql, params);
  if (rows.length !== 1) throw new Error(`Expected one row, got ${rows.length}: ${sql}`);
  return rows[0];
}

export async function count(from: string, params: unknown[] = []): Promise<number> {
  return Number((await one(`SELECT count(*) AS n FROM ${from}`, params)).n);
}

let clockOffset: Promise<number> | undefined;
/** The service shares the database's clock, which can drift from the host's under Docker Desktop. */
export async function serverNow(): Promise<number> {
  clockOffset ??= (async () => {
    const before = Date.now();
    const { t } = await one('SELECT extract(epoch FROM clock_timestamp()) * 1000 AS t');
    return Number(t) - (before + Date.now()) / 2;
  })();
  return Date.now() + (await clockOffset);
}

export interface HeldLock {
  /** Resolves once `n` other sessions wait behind the lock, or after `maxMs`. */
  waiters(n: number, maxMs?: number): Promise<number>;
  release(): Promise<void>;
}

/**
 * Locks rows from outside so that concurrent requests pile up at the same point. This makes races
 * reproducible instead of a matter of luck. Tests must still only assert outcomes that hold for any
 * interleaving, because an implementation may lock elsewhere.
 */
export async function holdRows(sql: string, params: unknown[]): Promise<HeldLock> {
  const client = await lockPool.connect();
  await client.query('BEGIN');
  const { rowCount } = await client.query(`${sql} FOR UPDATE`, params);
  if (!rowCount) throw new Error('holdRows matched nothing');
  const pid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid as number;
  return {
    async waiters(n, maxMs = 1500) {
      const deadline = Date.now() + maxMs;
      for (;;) {
        const seen = await count(
          `(WITH RECURSIVE b AS (
              SELECT $1::int AS pid
              UNION SELECT a.pid FROM pg_stat_activity a JOIN b ON b.pid = ANY(pg_blocking_pids(a.pid))
            ) SELECT pid FROM b WHERE pid <> $1) w`,
          [pid],
        );
        if (seen >= n || Date.now() > deadline) return seen;
        await new Promise((r) => setTimeout(r, 15));
      }
    },
    async release() {
      await client.query('COMMIT');
      client.release();
    },
  };
}

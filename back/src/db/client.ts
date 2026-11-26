import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { Config } from '../config.js';
import { schema } from './schema.js';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface ConexaoDb {
  db: Db;
  fechar(): Promise<void>;
  /** Connection string para bibliotecas que precisam de um Postgres real (pg-boss). */
  url?: string;
}

export const PASTA_MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle');

export async function conectar(config: Config): Promise<ConexaoDb> {
  if (config.DB_DRIVER === 'pglite') {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const client = new PGlite(config.PGLITE_DIR);
    const db = drizzle(client, { schema }) as unknown as Db;
    return { db, fechar: () => client.close() };
  }
  const pg = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new pg.default.Pool({ connectionString: config.DATABASE_URL, max: 10 });
  const db = drizzle(pool, { schema }) as unknown as Db;
  return { db, fechar: () => pool.end(), url: config.DATABASE_URL };
}

export async function migrar(config: Config, conexao: ConexaoDb): Promise<void> {
  if (config.DB_DRIVER === 'pglite') {
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(conexao.db as any, { migrationsFolder: PASTA_MIGRATIONS });
    return;
  }
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await migrate(conexao.db as any, { migrationsFolder: PASTA_MIGRATIONS });
}

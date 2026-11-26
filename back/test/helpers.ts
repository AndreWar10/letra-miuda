import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { FastifyInstance } from 'fastify';
import type { SessaoResposta } from '../src/contracts/index.js';
import { criarApp } from '../src/app.js';
import { carregarConfig } from '../src/config.js';
import { PASTA_MIGRATIONS, type Db } from '../src/db/client.js';
import { schema } from '../src/db/schema.js';
import type { Deps } from '../src/deps.js';
import { FilaMemoria } from '../src/infra/fila.js';
import { MailerLog } from '../src/infra/mailer.js';
import { StorageLocal } from '../src/infra/storage.js';
import { ExtratorPadrao, type Extrator } from '../src/pipeline/extracao.js';
import { ProvedorHeuristico } from '../src/pipeline/ia/heuristico.js';
import type { ProvedorIa } from '../src/pipeline/ia/tipos.js';
import { processarExtracao, processarLeitura } from '../src/pipeline/servico.js';

export interface Ambiente {
  app: FastifyInstance;
  deps: Deps;
  db: Db;
  fila: FilaMemoria;
  mailer: MailerLog;
  storageDir: string;
  fechar(): Promise<void>;
}

export async function criarAmbiente(opts: { extrator?: Extrator; ia?: ProvedorIa } = {}): Promise<Ambiente> {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Db;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await migrate(db as any, { migrationsFolder: PASTA_MIGRATIONS });
  const storageDir = await mkdtemp(path.join(os.tmpdir(), 'lm-teste-'));
  const config = carregarConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', RATE_LIMIT: 'false', LOCAL_STORAGE_DIR: storageDir } as NodeJS.ProcessEnv);
  const fila = new FilaMemoria(undefined, 1);
  const mailer = new MailerLog();
  const deps: Deps = {
    config,
    db,
    storage: new StorageLocal(storageDir),
    fila,
    mailer,
    extrator: opts.extrator ?? new ExtratorPadrao(config),
    ia: opts.ia ?? new ProvedorHeuristico(),
  };
  await fila.processar('extrair', ({ documentoId }) => processarExtracao(deps, documentoId));
  await fila.processar('ler', ({ leituraId }) => processarLeitura(deps, leituraId));
  const app = await criarApp(deps);
  await app.ready();
  return {
    app,
    deps,
    db,
    fila,
    mailer,
    storageDir,
    async fechar() {
      await app.close();
      await fila.parar();
      await client.close();
      await rm(storageDir, { recursive: true, force: true });
    },
  };
}

let contador = 0;
export async function cadastrar(app: FastifyInstance, canal: 'web' | 'app' = 'web') {
  contador++;
  const email = `pessoa${contador}-${Date.now()}@exemplo.com`;
  const r = await app.inject({
    method: 'POST',
    url: '/auth/cadastro',
    headers: { 'x-canal': canal },
    payload: { nome: 'Ana Teste', email, senha: 'senhaForte1', aceitePolitica: true },
  });
  if (r.statusCode !== 201) throw new Error(`cadastro falhou: ${r.body}`);
  const s = r.json() as SessaoResposta;
  return { ...s, email, senha: 'senhaForte1', auth: { authorization: `Bearer ${s.accessToken}`, 'x-canal': canal } };
}

/** Monta um corpo multipart/form-data para app.inject. */
export function multipart(arquivos: { nome: string; dados: Buffer; tipo: string }[]) {
  const boundary = `----lm${Math.random().toString(16).slice(2)}`;
  const partes: Buffer[] = [];
  for (const a of arquivos) {
    partes.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="arquivo"; filename="${a.nome}"\r\nContent-Type: ${a.tipo}\r\n\r\n`),
      a.dados,
      Buffer.from('\r\n'),
    );
  }
  partes.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(partes), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

/** Executa SQL cru e devolve as linhas (para verificações de integridade nos testes). */
export async function consultar<T = Record<string, unknown>>(db: Db, query: Parameters<Db['execute']>[0]): Promise<T[]> {
  const r = (await db.execute(query)) as unknown as { rows: T[] };
  return r.rows;
}

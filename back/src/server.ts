import { criarApp } from './app.js';
import { carregarConfig } from './config.js';
import { conectar, migrar } from './db/client.js';
import type { Deps } from './deps.js';
import { FilaMemoria, FilaPgBoss, type Fila } from './infra/fila.js';
import { criarMailer } from './infra/mailer.js';
import { criarStorage } from './infra/storage.js';
import { ExtratorPadrao } from './pipeline/extracao.js';
import { criarProvedorIa } from './pipeline/ia/index.js';
import { iniciarWorker } from './worker.js';

const config = carregarConfig();
const conexao = await conectar(config);
if (config.MIGRATE_ON_START) await migrar(config, conexao);

const extrator = new ExtratorPadrao(config);
let fila: Fila = new FilaMemoria();
const deps: Deps = {
  config,
  db: conexao.db,
  storage: await criarStorage(config),
  fila,
  mailer: { enviar: async () => {} },
  extrator,
  ia: criarProvedorIa(config),
};

const app = await criarApp(deps);
deps.mailer = await criarMailer(config, app.log);
if (config.QUEUE_DRIVER === 'pgboss') {
  if (!conexao.url) throw new Error('QUEUE_DRIVER=pgboss exige DB_DRIVER=pg.');
  fila = await FilaPgBoss.criar(conexao.url, app.log);
} else {
  fila = new FilaMemoria(app.log);
}
deps.fila = fila;

let pararWorker: (() => void) | undefined;
if (config.RUN_WORKER) pararWorker = await iniciarWorker(deps, app.log);

app.log.info({ ia: deps.ia.modelo, db: config.DB_DRIVER, storage: config.STORAGE_DRIVER, fila: config.QUEUE_DRIVER }, 'configuração');

const encerrar = async (sinal: string) => {
  app.log.info({ sinal }, 'encerrando');
  pararWorker?.();
  await app.close();
  await fila.parar();
  await extrator.encerrar();
  await conexao.fechar();
  process.exit(0);
};
process.on('SIGINT', () => void encerrar('SIGINT'));
process.on('SIGTERM', () => void encerrar('SIGTERM'));

await app.listen({ host: config.HOST, port: config.PORT });

import type { Config } from './config.js';
import type { Db } from './db/client.js';
import type { Fila } from './infra/fila.js';
import type { Mailer } from './infra/mailer.js';
import type { Storage } from './infra/storage.js';
import type { Extrator } from './pipeline/extracao.js';
import type { ProvedorIa } from './pipeline/ia/tipos.js';

/** Dependências injetadas na aplicação — trocadas por dublês nos testes. */
export interface Deps {
  config: Config;
  db: Db;
  storage: Storage;
  fila: Fila;
  mailer: Mailer;
  extrator: Extrator;
  ia: ProvedorIa;
  agora?: () => Date;
}

import type { FastifyBaseLogger } from 'fastify';

export type Jobs = {
  extrair: { documentoId: string };
  ler: { leituraId: string };
};
export type NomeJob = keyof Jobs;
export type Handler<N extends NomeJob> = (dados: Jobs[N]) => Promise<void>;

/** Fila de processamento assíncrono do pipeline (RNF006: o usuário pode sair da tela). */
export interface Fila {
  enviar<N extends NomeJob>(nome: N, dados: Jobs[N]): Promise<void>;
  processar<N extends NomeJob>(nome: N, handler: Handler<N>): Promise<void>;
  parar(): Promise<void>;
}

/**
 * Fila em processo, com retentativas. Usada em dev e testes.
 * `ocioso()` permite aos testes aguardar o pipeline terminar.
 */
export class FilaMemoria implements Fila {
  private handlers = new Map<NomeJob, Handler<NomeJob>>();
  private pendentes = new Set<Promise<void>>();
  private parada = false;

  constructor(
    private readonly log?: Pick<FastifyBaseLogger, 'error' | 'warn'>,
    private readonly tentativas = 2,
  ) {}

  async enviar<N extends NomeJob>(nome: N, dados: Jobs[N]) {
    if (this.parada) return;
    const p = this.executar(nome, dados).finally(() => this.pendentes.delete(p));
    this.pendentes.add(p);
  }

  private async executar<N extends NomeJob>(nome: N, dados: Jobs[N]) {
    await new Promise((r) => setImmediate(r));
    const handler = this.handlers.get(nome) as Handler<N> | undefined;
    if (!handler) {
      this.log?.warn({ nome }, 'job sem handler registrado');
      return;
    }
    for (let t = 1; t <= this.tentativas; t++) {
      try {
        await handler(dados);
        return;
      } catch (err) {
        this.log?.error({ err, nome, tentativa: t }, 'falha no job');
      }
    }
  }

  async processar<N extends NomeJob>(nome: N, handler: Handler<N>) {
    this.handlers.set(nome, handler as Handler<NomeJob>);
  }

  async ocioso() {
    while (this.pendentes.size) await Promise.allSettled([...this.pendentes]);
  }

  async parar() {
    this.parada = true;
    await this.ocioso();
  }
}

/** Fila durável sobre o próprio PostgreSQL (sem Redis). */
export class FilaPgBoss implements Fila {
  private constructor(private readonly boss: import('pg-boss').PgBoss) {}

  static async criar(url: string, log: FastifyBaseLogger): Promise<FilaPgBoss> {
    const { PgBoss } = await import('pg-boss');
    const boss = new PgBoss(url);
    boss.on('error', (err: unknown) => log.error({ err }, 'pg-boss'));
    await boss.start();
    for (const nome of ['extrair', 'ler'] as const) {
      await boss.createQueue(nome, { retryLimit: 2, retryDelay: 5, expireInSeconds: 600 });
    }
    return new FilaPgBoss(boss);
  }

  async enviar<N extends NomeJob>(nome: N, dados: Jobs[N]) {
    await this.boss.send(nome, dados);
  }

  async processar<N extends NomeJob>(nome: N, handler: Handler<N>) {
    await this.boss.work<Jobs[N]>(nome, { localConcurrency: 2 }, async (jobs) => {
      for (const job of jobs) await handler(job.data);
    });
  }

  async parar() {
    await this.boss.stop({ graceful: true });
  }
}

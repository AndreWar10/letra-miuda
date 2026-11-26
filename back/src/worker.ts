import type { FastifyBaseLogger } from 'fastify';
import type { Deps } from './deps.js';
import { expurgarVencidos, processarExtracao, processarLeitura, reenfileirarPendentes } from './pipeline/servico.js';

/** Registra os handlers do pipeline e o expurgo periódico. Retorna função para parar. */
export async function iniciarWorker(deps: Deps, log: FastifyBaseLogger): Promise<() => void> {
  await deps.fila.processar('extrair', async ({ documentoId }) => {
    try {
      await processarExtracao(deps, documentoId, log);
    } catch (err) {
      log.error({ err, documentoId }, 'falha na extração');
      const { documento } = await import('./db/schema.js');
      const { eq } = await import('drizzle-orm');
      await deps.db.update(documento).set({ status: 'falha' }).where(eq(documento.id, documentoId));
    }
  });
  await deps.fila.processar('ler', ({ leituraId }) => processarLeitura(deps, leituraId, log));
  await reenfileirarPendentes(deps);

  const expurgo = async () => {
    try {
      await expurgarVencidos(deps, log);
    } catch (err) {
      log.error({ err }, 'falha no expurgo');
    }
  };
  await expurgo();
  const timer = setInterval(expurgo, 60 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

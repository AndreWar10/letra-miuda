import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { leituraDetalheSchema, reconhecerAvisoSchema, VERSOES_TEXTO } from '../../contracts/index.js';
import { consentimento, documento, leitura, pagina } from '../../db/schema.js';
import type { Deps } from '../../deps.js';
import { AppError, naoEncontrado } from '../../lib/erros.js';
import { canalDaRequisicao } from '../auth/plugin.js';
import { leituraDoTitular, montarLeitura } from '../documentos/consultas.js';
import { gerarPdfLeitura } from './exportar-pdf.js';

const idParams = z.object({ id: z.string().uuid() });

export async function leiturasRotas(app: FastifyInstance, deps: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = deps;
  app.addHook('onRequest', app.autenticar);

  r.get('/leituras/:id', { schema: { params: idParams, response: { 200: leituraDetalheSchema } } }, async (req) =>
    montarLeitura(db, req.auth.usuarioId, req.params.id),
  );

  /** HU09/RN001 — reconhecimento do aviso, registrado com data e hora. Bula exige consentimento de dado de saúde (LGPD art. 11). */
  r.post(
    '/leituras/:id/aviso',
    { schema: { params: idParams, body: reconhecerAvisoSchema, response: { 200: leituraDetalheSchema } } },
    async (req) => {
      const { leitura: l } = await leituraDoTitular(db, req.auth.usuarioId, req.params.id);
      const atual = await montarLeitura(db, req.auth.usuarioId, l.id);
      if (atual.aviso.exigeConsentimentoSaude && !req.body.consentimentoSaude) {
        throw new AppError(422, 'consentimento_saude', 'Para ler bulas, precisamos do seu consentimento para tratar dado de saúde.');
      }
      const canal = canalDaRequisicao(req);
      await db.transaction(async (tx) => {
        if (atual.aviso.exigeConsentimentoSaude) {
          await tx.insert(consentimento).values({ usuarioId: req.auth.usuarioId, tipo: 'dado_saude', versaoTexto: VERSOES_TEXTO.dado_saude, canal });
        }
        if (!l.avisoReconhecidoEm) {
          await tx.update(leitura).set({ avisoReconhecidoEm: new Date() }).where(eq(leitura.id, l.id));
          await tx.insert(consentimento).values({
            usuarioId: req.auth.usuarioId,
            tipo: 'aviso_limite_profissional',
            versaoTexto: VERSOES_TEXTO.aviso_limite_profissional,
            canal,
          });
        }
      });
      return montarLeitura(db, req.auth.usuarioId, l.id);
    },
  );

  /** RNF005 — após falha do modelo, o usuário pode tentar de novo (sem texto improvisado). */
  r.post('/leituras/:id/tentar-novamente', { schema: { params: idParams, response: { 200: leituraDetalheSchema } } }, async (req) => {
    const { leitura: l } = await leituraDoTitular(db, req.auth.usuarioId, req.params.id);
    if (l.status !== 'falha') throw new AppError(409, 'sem_falha', 'Esta leitura não está com falha.');
    await db.transaction(async (tx) => {
      await tx.update(leitura).set({ status: 'processando' }).where(eq(leitura.id, l.id));
      await tx.update(documento).set({ status: 'processando' }).where(eq(documento.id, l.documentoId));
    });
    await deps.fila.enviar('ler', { leituraId: l.id });
    return montarLeitura(db, req.auth.usuarioId, l.id);
  });

  r.get('/leituras/:id/pdf', { schema: { params: idParams } }, async (req, reply) => {
    const l = await montarLeitura(db, req.auth.usuarioId, req.params.id);
    if (!l.itens) throw new AppError(409, 'leitura_indisponivel', 'Reconheça o aviso e aguarde a leitura terminar para exportar.');
    const pdf = await gerarPdfLeitura(l);
    const nome = `leitura-${l.titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').toLowerCase().slice(0, 60)}.pdf`;
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename="${nome}"`)
      .header('cache-control', 'no-store')
      .send(pdf);
  });

  /** Imagem da página para o destaque do trecho-fonte (HU08). Só para o titular. */
  r.get('/paginas/:id/imagem', { schema: { params: idParams } }, async (req, reply) => {
    const [p] = await db
      .select({ storageKey: pagina.storageKey })
      .from(pagina)
      .innerJoin(documento, eq(documento.id, pagina.documentoId))
      .where(and(eq(pagina.id, req.params.id), eq(documento.usuarioId, req.auth.usuarioId)));
    if (!p) throw naoEncontrado('Página');
    const img = await deps.storage.ler(p.storageKey);
    return reply.header('content-type', 'image/png').header('cache-control', 'private, max-age=300').send(img);
  });
}

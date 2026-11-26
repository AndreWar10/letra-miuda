import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  confirmarTipoSchema,
  documentoSchema,
  historicoItemSchema,
  LIMITES_ENVIO,
  NOMES_TIPO,
  TIPOS_ATIVOS,
} from '../../contracts/index.js';
import { classificacao, documento } from '../../db/schema.js';
import type { Deps } from '../../deps.js';
import { AppError, requisicaoInvalida } from '../../lib/erros.js';
import { prefixoDocumento } from '../../infra/storage.js';
import type { ArquivoEnviado } from '../../pipeline/extracao.js';
import type { TipoAtivo } from '../../pipeline/ia/tipos.js';
import { iniciarLeitura, manifestoOriginais, MENSAGEM_RECUSA } from '../../pipeline/servico.js';
import { canalDaRequisicao } from '../auth/plugin.js';
import { documentoDoTitular, listarHistorico, montarDocumento, separarMotivo, ultimaClassificacao } from './consultas.js';

/** Identifica o formato pelos bytes iniciais — não confia no Content-Type do cliente. */
export function detectarMime(buf: Buffer): ArquivoEnviado['mime'] | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

const idParams = z.object({ id: z.string().uuid() });
const MSG_FORMATOS = 'Envie um PDF ou imagens JPG/PNG (até 20 MB e 30 páginas).';

export async function documentosRotas(app: FastifyInstance, deps: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = deps;
  app.addHook('onRequest', app.autenticar);

  /** UC002 — envio de documento (1 PDF ou até 30 imagens). Responde 202 e processa em segundo plano. */
  r.post('/documentos', { schema: { response: { 202: documentoSchema } } }, async (req, reply) => {
    if (!req.isMultipart()) throw requisicaoInvalida(MSG_FORMATOS);
    const arquivos: (ArquivoEnviado & { nome: string })[] = [];
    let total = 0;
    try {
      for await (const parte of req.files()) {
        const dados = await parte.toBuffer();
        total += dados.length;
        if (total > LIMITES_ENVIO.maxBytes) throw new AppError(413, 'arquivo_grande', `O envio passou de 20 MB. ${MSG_FORMATOS}`);
        const mime = detectarMime(dados);
        if (!mime) {
          throw new AppError(415, 'formato_invalido', `Não foi possível usar “${parte.filename}”: esse formato não é aceito. Salve como PDF, JPG ou PNG e envie de novo.`);
        }
        arquivos.push({ dados, mime, nome: parte.filename });
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      if ((err as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError(413, 'arquivo_grande', `O arquivo passou de 20 MB. ${MSG_FORMATOS}`);
      if ((err as { code?: string }).code === 'FST_FILES_LIMIT') throw new AppError(413, 'paginas_demais', `Envie no máximo 30 páginas.`);
      throw err;
    }
    if (!arquivos.length) throw requisicaoInvalida(`Nenhum arquivo recebido. ${MSG_FORMATOS}`);

    const pdfs = arquivos.filter((a) => a.mime === 'application/pdf');
    if (pdfs.length && arquivos.length > 1) throw requisicaoInvalida('Envie um único PDF, ou então só imagens das páginas.');

    let totalPaginas = arquivos.length;
    if (pdfs.length) {
      try {
        totalPaginas = await deps.extrator.contarPaginasPdf(pdfs[0]!.dados);
      } catch {
        throw new AppError(422, 'arquivo_corrompido', 'Este PDF parece corrompido ou protegido por senha. Tente outro arquivo.');
      }
    }
    if (totalPaginas > LIMITES_ENVIO.maxPaginas) {
      throw new AppError(413, 'paginas_demais', `O documento tem ${totalPaginas} páginas; o limite é ${LIMITES_ENVIO.maxPaginas}.`);
    }

    const agora = deps.agora?.() ?? new Date();
    const [doc] = await db
      .insert(documento)
      .values({
        usuarioId: req.auth.usuarioId,
        canalOrigem: canalDaRequisicao(req),
        nomeOriginal: arquivos[0]!.nome?.slice(0, 255) ?? null,
        mimeType: arquivos[0]!.mime,
        tamanhoBytes: total,
        totalPaginas: Math.max(1, totalPaginas),
        expiraEm: new Date(agora.getTime() + deps.config.RETENCAO_DIAS * 86_400_000),
      })
      .returning();

    const prefixo = prefixoDocumento(req.auth.usuarioId, doc!.id);
    const manifesto = [];
    for (const [i, a] of arquivos.entries()) {
      const chave = `${prefixo}original/${i + 1}.${a.mime === 'application/pdf' ? 'pdf' : a.mime === 'image/png' ? 'png' : 'jpg'}`;
      await deps.storage.salvar(chave, a.dados, a.mime);
      manifesto.push({ chave, mime: a.mime });
    }
    await deps.storage.salvar(manifestoOriginais(req.auth.usuarioId, doc!.id), Buffer.from(JSON.stringify(manifesto)), 'application/json');
    await deps.fila.enviar('extrair', { documentoId: doc!.id });

    return reply.code(202).send(await montarDocumento(db, req.auth.usuarioId, doc!.id));
  });

  r.get('/documentos/:id', { schema: { params: idParams, response: { 200: documentoSchema } } }, async (req) =>
    montarDocumento(db, req.auth.usuarioId, req.params.id),
  );

  /** UC003 — confirmar/corrigir o tipo ou declarar "não é nenhum desses". */
  r.post(
    '/documentos/:id/confirmar-tipo',
    { schema: { params: idParams, body: confirmarTipoSchema, response: { 200: documentoSchema } } },
    async (req) => {
      const d = await documentoDoTitular(db, req.auth.usuarioId, req.params.id);
      const ultima = await ultimaClassificacao(db, d.id);
      const { motivo } = separarMotivo(ultima?.motivoRecusa ?? null);

      if (['recebido', 'extraindo', 'processando'].includes(d.status)) {
        throw new AppError(409, 'em_processamento', 'O documento ainda está sendo processado. Aguarde alguns segundos.');
      }
      if (motivo === 'sem_texto' || motivo === 'ilegivel') {
        throw new AppError(409, 'reenvio_necessario', 'Não conseguimos ler este documento. Envie uma nova foto ou o PDF.');
      }

      if ('nenhum' in req.body) {
        await db.insert(classificacao).values({
          documentoId: d.id,
          tipoSugerido: ultima?.tipoSugerido ?? null,
          confianca: ultima?.confianca ?? 'baixa',
          motivoRecusa: `nenhum_dos_tipos|${MENSAGEM_RECUSA.nenhum_dos_tipos}`,
        });
        await db.update(documento).set({ status: 'recusado' }).where(eq(documento.id, d.id));
        return montarDocumento(db, req.auth.usuarioId, d.id);
      }

      const tipo = req.body.tipo;
      if (!TIPOS_ATIVOS.includes(tipo)) {
        throw new AppError(
          422,
          'tipo_nao_suportado',
          `Ainda não lemos ${NOMES_TIPO[tipo].toLowerCase()}. Nesta versão: contrato, bula de medicamento e conta de consumo.`,
        );
      }
      const agora = new Date();
      await db.insert(classificacao).values({
        documentoId: d.id,
        tipoSugerido: ultima?.tipoSugerido ?? null,
        confianca: ultima?.confianca ?? 'baixa',
        tipoConfirmado: tipo,
        confirmadoEm: agora,
      });
      await iniciarLeitura(deps, d.id, tipo as TipoAtivo);
      return montarDocumento(db, req.auth.usuarioId, d.id);
    },
  );

  /** HU12/UC005 — exclusão de documento + leitura + evidências + páginas + arquivos, nos dois canais. */
  r.delete('/documentos/:id', { schema: { params: idParams } }, async (req, reply) => {
    const d = await documentoDoTitular(db, req.auth.usuarioId, req.params.id);
    await deps.storage.removerPrefixo(prefixoDocumento(d.usuarioId, d.id));
    await db.delete(documento).where(eq(documento.id, d.id));
    return reply.code(204).send();
  });

  r.get(
    '/historico',
    { schema: { querystring: z.object({ busca: z.string().max(100).optional() }), response: { 200: z.array(historicoItemSchema) } } },
    async (req) => listarHistorico(db, req.auth.usuarioId, req.query.busca),
  );
}

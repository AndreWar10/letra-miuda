import { and, asc, eq, inArray, lt } from 'drizzle-orm';
import { TIPOS_ATIVOS, type MotivoRecusa, type TipoDocumental } from '../contracts/index.js';
import type { FastifyBaseLogger } from 'fastify';
import { classificacao, documento, evidencia, itemLeitura, leitura, pagina, tipoDocumental } from '../db/schema.js';
import type { Deps } from '../deps.js';
import { prefixoDocumento } from '../infra/storage.js';
import { avaliarQualidade, type ArquivoEnviado } from './extracao.js';
import { FalhaIa, type TipoAtivo } from './ia/tipos.js';
import { calcularConfianca } from './marcadores.js';
import type { LinhaComPagina } from './texto.js';
import { validarLeitura } from './validacao.js';

export const MENSAGEM_RECUSA: Record<MotivoRecusa, string> = {
  tipo_nao_suportado: 'Nesta versão o Letra Miúda lê apenas contratos, bulas de medicamento e contas de consumo.',
  sem_texto: 'Não encontramos texto de documento nas imagens. Envie uma foto do papel ou o PDF.',
  ilegivel: 'Não foi possível ler o documento com segurança. Tente de novo com o papel plano, boa luz e as margens visíveis.',
  nenhum_dos_tipos: 'Você indicou que o documento não é de nenhum dos tipos aceitos.',
};

export const manifestoOriginais = (usuarioId: string, documentoId: string) =>
  `${prefixoDocumento(usuarioId, documentoId)}original/manifesto.json`;

type Log = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;

/** Job "extrair": OCR/texto com posição → RN006 → classificação (UC003, passos 1–2). */
export async function processarExtracao(deps: Deps, documentoId: string, log?: Log): Promise<void> {
  const { db, storage, extrator, ia } = deps;
  const [doc] = await db.select().from(documento).where(eq(documento.id, documentoId));
  if (!doc || !['recebido', 'extraindo'].includes(doc.status)) return; // idempotente

  await db.update(documento).set({ status: 'extraindo' }).where(eq(documento.id, documentoId));

  const manifesto = JSON.parse((await storage.ler(manifestoOriginais(doc.usuarioId, doc.id))).toString('utf8')) as {
    chave: string;
    mime: ArquivoEnviado['mime'];
  }[];
  const arquivos: ArquivoEnviado[] = [];
  for (const m of manifesto) arquivos.push({ dados: await storage.ler(m.chave), mime: m.mime });

  const paginas = await extrator.extrair(arquivos);

  await db.delete(pagina).where(eq(pagina.documentoId, doc.id));
  for (const p of paginas) {
    const chave = `${prefixoDocumento(doc.usuarioId, doc.id)}paginas/${p.numero}.png`;
    await storage.salvar(chave, p.imagem, 'image/png');
    await db.insert(pagina).values({
      documentoId: doc.id,
      numero: p.numero,
      storageKey: chave,
      largura: p.largura,
      altura: p.altura,
      textoExtraido: p.texto,
      linhas: p.linhas,
      qualidadeOcr: Math.min(1, Math.max(0, p.qualidade)),
    });
  }
  await db.update(documento).set({ totalPaginas: Math.min(30, Math.max(1, paginas.length)) }).where(eq(documento.id, doc.id));

  const qualidade = avaliarQualidade(paginas);
  if (!qualidade.ok) {
    await db.insert(classificacao).values({ documentoId: doc.id, tipoSugerido: null, confianca: 'baixa', motivoRecusa: `${qualidade.motivo}|${qualidade.mensagem}` });
    await db.update(documento).set({ status: 'recusado' }).where(eq(documento.id, doc.id));
    log?.info({ documentoId, motivo: qualidade.motivo }, 'documento recusado na extração');
    return;
  }

  const linhas = paginas.flatMap((p) => p.linhas.map((l) => ({ id: l.id, texto: l.texto })));
  const textoTodo = linhas.map((l) => l.texto).join('\n');
  const { tipo } = await ia.classificar(linhas);
  const tipoModelo: TipoDocumental | null = tipo === 'outro' ? null : tipo;
  const confianca = calcularConfianca(tipoModelo, textoTodo);

  const suportado = tipoModelo !== null && TIPOS_ATIVOS.includes(tipoModelo);
  await db.insert(classificacao).values({
    documentoId: doc.id,
    tipoSugerido: tipoModelo,
    confianca,
    motivoRecusa: suportado ? null : `tipo_nao_suportado|${MENSAGEM_RECUSA.tipo_nao_suportado}`,
  });
  await db.update(documento).set({ status: suportado ? 'aguardando_confirmacao' : 'recusado' }).where(eq(documento.id, doc.id));
}

/** Job "ler": gera a leitura no esquema do tipo confirmado e grava com evidências (UC004). */
export async function processarLeitura(deps: Deps, leituraId: string, log?: Log): Promise<void> {
  const { db, ia } = deps;
  const [lt_] = await db.select().from(leitura).where(eq(leitura.id, leituraId));
  if (!lt_ || lt_.status !== 'processando') return; // idempotente

  const paginas = await db.select().from(pagina).where(eq(pagina.documentoId, lt_.documentoId)).orderBy(asc(pagina.numero));
  const linhas: LinhaComPagina[] = paginas.flatMap((p) => (p.linhas ?? []).map((l) => ({ ...l, pagina: p.numero })));
  const tipo = lt_.tipoCodigo as TipoAtivo;

  let validada;
  try {
    const saida = await ia.ler(tipo, linhas.map((l) => ({ id: l.id, texto: l.texto })));
    validada = validarLeitura(tipo, saida, linhas);
  } catch (err) {
    // RNF005: se o modelo falhar, não improvisa texto — marca falha e permite nova tentativa.
    log?.error({ err: err instanceof FalhaIa ? err.message : err, leituraId }, 'falha ao gerar leitura');
    await db.transaction(async (tx) => {
      await tx.update(leitura).set({ status: 'falha' }).where(eq(leitura.id, leituraId));
      await tx.update(documento).set({ status: 'falha' }).where(eq(documento.id, lt_.documentoId));
    });
    return;
  }

  const paginaPorNumero = new Map(paginas.map((p) => [p.numero, p]));
  await db.transaction(async (tx) => {
    await tx.delete(itemLeitura).where(eq(itemLeitura.leituraId, leituraId));
    for (const item of validada.itens) {
      const [criado] = await tx
        .insert(itemLeitura)
        .values({
          leituraId,
          camada: item.camada,
          rubrica: item.rubrica.slice(0, 60),
          titulo: item.titulo,
          texto: item.texto,
          referencia: item.referencia?.slice(0, 80) ?? null,
          localizado: item.localizado,
          ordem: item.ordem,
        })
        .returning({ id: itemLeitura.id });
      for (const ev of item.evidencias) {
        const pg = paginaPorNumero.get(ev.paginaNumero)!;
        const inicio = pg.textoExtraido?.indexOf(ev.trecho) ?? -1;
        await tx.insert(evidencia).values({
          itemId: criado!.id,
          paginaId: pg.id,
          trecho: ev.trecho,
          bbox: ev.bbox,
          inicio: inicio >= 0 ? inicio : null,
          fim: inicio >= 0 ? inicio + ev.trecho.length : null,
        });
      }
    }
    await tx
      .update(leitura)
      .set({ status: 'concluida', titulo: validada.titulo, concluidaEm: new Date() })
      .where(eq(leitura.id, leituraId));
    await tx.update(documento).set({ status: 'concluido' }).where(eq(documento.id, lt_.documentoId));
  });
  log?.info({ leituraId, itens: validada.itens.length, descartados: validada.descartados }, 'leitura concluída');
}

/** Cria (ou recria) a leitura no tipo confirmado e enfileira. Correção de tipo refaz a leitura (HU03). */
export async function iniciarLeitura(deps: Deps, documentoId: string, tipo: TipoAtivo): Promise<string> {
  const { db, fila, ia } = deps;
  const [td] = await db.select().from(tipoDocumental).where(eq(tipoDocumental.codigo, tipo));
  const leituraId = await db.transaction(async (tx) => {
    await tx.delete(leitura).where(eq(leitura.documentoId, documentoId));
    const [nova] = await tx
      .insert(leitura)
      .values({ documentoId, tipoCodigo: tipo, versaoEsquema: td!.versaoEsquema, modeloIa: ia.modelo })
      .returning({ id: leitura.id });
    await tx.update(documento).set({ status: 'processando' }).where(eq(documento.id, documentoId));
    return nova!.id;
  });
  await fila.enviar('ler', { leituraId });
  return leituraId;
}

/** Expurgo de documentos vencidos (retenção mínima — RNF004). Remove banco e storage. */
export async function expurgarVencidos(deps: Deps, log?: Log): Promise<number> {
  const { db, storage } = deps;
  const agora = deps.agora?.() ?? new Date();
  const vencidos = await db
    .select({ id: documento.id, usuarioId: documento.usuarioId })
    .from(documento)
    .where(lt(documento.expiraEm, agora));
  for (const d of vencidos) await storage.removerPrefixo(prefixoDocumento(d.usuarioId, d.id));
  if (vencidos.length) {
    await db.delete(documento).where(inArray(documento.id, vencidos.map((d) => d.id)));
    log?.info({ total: vencidos.length }, 'documentos expurgados por retenção');
  }
  return vencidos.length;
}

/** Documentos presos em "extraindo"/"processando" (ex.: queda do processo) voltam para a fila. */
export async function reenfileirarPendentes(deps: Deps): Promise<void> {
  const { db, fila } = deps;
  const docs = await db.select({ id: documento.id }).from(documento).where(inArray(documento.status, ['recebido', 'extraindo']));
  for (const d of docs) {
    await db.update(documento).set({ status: 'recebido' }).where(and(eq(documento.id, d.id), eq(documento.status, 'extraindo')));
    await fila.enviar('extrair', { documentoId: d.id });
  }
  const lts = await db.select({ id: leitura.id }).from(leitura).where(eq(leitura.status, 'processando'));
  for (const l of lts) await fila.enviar('ler', { leituraId: l.id });
}

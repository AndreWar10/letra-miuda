import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  AVISO_POR_TIPO,
  NOMES_TIPO,
  type Classificacao,
  type Documento,
  type HistoricoItem,
  type LeituraDetalhe,
  type MotivoRecusa,
  type TipoDocumental,
} from '../../contracts/index.js';
import type { Db } from '../../db/client.js';
import { classificacao, consentimento, documento, evidencia, itemLeitura, leitura, pagina } from '../../db/schema.js';
import { naoEncontrado } from '../../lib/erros.js';

/** Carrega documento do titular; recurso de outro usuário é 404 (UC005 3a: "não exibe o recurso"). */
export async function documentoDoTitular(db: Db, usuarioId: string, documentoId: string) {
  const [d] = await db.select().from(documento).where(and(eq(documento.id, documentoId), eq(documento.usuarioId, usuarioId)));
  if (!d) throw naoEncontrado('Documento');
  return d;
}

export async function leituraDoTitular(db: Db, usuarioId: string, leituraId: string) {
  const [r] = await db
    .select({ leitura, documento })
    .from(leitura)
    .innerJoin(documento, eq(documento.id, leitura.documentoId))
    .where(and(eq(leitura.id, leituraId), eq(documento.usuarioId, usuarioId)));
  if (!r) throw naoEncontrado('Leitura');
  return r;
}

export function separarMotivo(bruto: string | null): { motivo: MotivoRecusa | null; mensagem: string | null } {
  if (!bruto) return { motivo: null, mensagem: null };
  const [motivo, ...resto] = bruto.split('|');
  return { motivo: motivo as MotivoRecusa, mensagem: resto.join('|') || null };
}

export async function ultimaClassificacao(db: Db, documentoId: string) {
  const [c] = await db
    .select()
    .from(classificacao)
    .where(eq(classificacao.documentoId, documentoId))
    .orderBy(desc(classificacao.criadoEm))
    .limit(1);
  return c ?? null;
}

export async function montarDocumento(db: Db, usuarioId: string, documentoId: string): Promise<Documento> {
  const d = await documentoDoTitular(db, usuarioId, documentoId);
  const c = await ultimaClassificacao(db, d.id);
  const [l] = await db.select({ id: leitura.id }).from(leitura).where(eq(leitura.documentoId, d.id));
  let cls: Classificacao | null = null;
  if (c) {
    const { motivo, mensagem } = separarMotivo(c.motivoRecusa);
    cls = {
      tipoSugerido: c.tipoSugerido as TipoDocumental | null,
      confianca: c.confianca as Classificacao['confianca'],
      tipoConfirmado: c.tipoConfirmado as TipoDocumental | null,
      motivoRecusa: motivo,
      mensagemRecusa: mensagem,
    };
  }
  return {
    id: d.id,
    canalOrigem: d.canalOrigem,
    status: d.status,
    totalPaginas: d.totalPaginas,
    criadoEm: d.criadoEm.toISOString(),
    classificacao: cls,
    leituraId: l?.id ?? null,
  };
}

export async function listarHistorico(db: Db, usuarioId: string, busca?: string): Promise<HistoricoItem[]> {
  const docs = await db
    .select()
    .from(documento)
    .where(eq(documento.usuarioId, usuarioId))
    .orderBy(desc(documento.criadoEm))
    .limit(200);
  if (!docs.length) return [];
  const ids = docs.map((d) => d.id);
  const leituras = await db.select().from(leitura).where(inArray(leitura.documentoId, ids));
  const riscos = leituras.length
    ? await db
        .select({ leituraId: itemLeitura.leituraId })
        .from(itemLeitura)
        .where(and(inArray(itemLeitura.leituraId, leituras.map((l) => l.id)), eq(itemLeitura.camada, 'risco'), eq(itemLeitura.localizado, true)))
    : [];
  const classifs = await db.select().from(classificacao).where(inArray(classificacao.documentoId, ids)).orderBy(desc(classificacao.criadoEm));

  const itens = docs.map((d): HistoricoItem => {
    const l = leituras.find((x) => x.documentoId === d.id);
    const c = classifs.find((x) => x.documentoId === d.id);
    const tipo = (l?.tipoCodigo ?? c?.tipoConfirmado ?? c?.tipoSugerido ?? null) as TipoDocumental | null;
    return {
      documentoId: d.id,
      leituraId: l?.id ?? null,
      titulo: l?.titulo ?? (tipo ? NOMES_TIPO[tipo] : null) ?? d.nomeOriginal ?? 'Documento',
      tipo,
      canalOrigem: d.canalOrigem,
      status: d.status,
      criadoEm: d.criadoEm.toISOString(),
      totalRiscos: l ? riscos.filter((r) => r.leituraId === l.id).length : 0,
      avisoPendente: !!l && l.status === 'concluida' && !l.avisoReconhecidoEm,
    };
  });
  if (!busca?.trim()) return itens;
  const q = busca.trim().toLowerCase();
  return itens.filter((i) => i.titulo.toLowerCase().includes(q) || (i.tipo && NOMES_TIPO[i.tipo].toLowerCase().includes(q)));
}

export async function montarLeitura(db: Db, usuarioId: string, leituraId: string): Promise<LeituraDetalhe> {
  const { leitura: l, documento: d } = await leituraDoTitular(db, usuarioId, leituraId);
  const tipo = l.tipoCodigo as keyof typeof AVISO_POR_TIPO;
  const paginas = await db.select().from(pagina).where(eq(pagina.documentoId, d.id)).orderBy(asc(pagina.numero));
  const itensDb = await db.select().from(itemLeitura).where(eq(itemLeitura.leituraId, l.id)).orderBy(asc(itemLeitura.ordem));
  const evids = itensDb.length
    ? await db.select().from(evidencia).where(inArray(evidencia.itemId, itensDb.map((i) => i.id)))
    : [];
  const numeroPagina = new Map(paginas.map((p) => [p.id, p.numero]));

  let exigeConsentimentoSaude = false;
  if (tipo === 'bula') {
    const [c] = await db
      .select({ id: consentimento.id })
      .from(consentimento)
      .where(and(eq(consentimento.usuarioId, usuarioId), eq(consentimento.tipo, 'dado_saude')));
    exigeConsentimentoSaude = !c;
  }

  const liberada = l.status === 'concluida' && !!l.avisoReconhecidoEm;
  return {
    id: l.id,
    documentoId: d.id,
    titulo: l.titulo ?? NOMES_TIPO[tipo],
    tipo,
    canalOrigem: d.canalOrigem,
    status: l.status,
    criadoEm: d.criadoEm.toISOString(),
    totalRiscos: itensDb.filter((i) => i.camada === 'risco' && i.localizado).length,
    avisoPendente: l.status === 'concluida' && !l.avisoReconhecidoEm,
    totalPaginas: d.totalPaginas,
    paginas: paginas.map((p) => ({ id: p.id, numero: p.numero, largura: p.largura, altura: p.altura })),
    aviso: { texto: AVISO_POR_TIPO[tipo] ?? '', reconhecidoEm: l.avisoReconhecidoEm?.toISOString() ?? null, exigeConsentimentoSaude },
    modeloIa: l.modeloIa,
    // RN001: o resultado só é exibido depois que o usuário reconhece o aviso.
    itens: liberada
      ? itensDb.map((i) => ({
          id: i.id,
          camada: i.camada,
          rubrica: i.rubrica,
          titulo: i.titulo,
          texto: i.texto,
          localizado: i.localizado,
          referencia: i.referencia,
          evidencias: evids
            .filter((e) => e.itemId === i.id)
            .map((e) => ({ id: e.id, paginaId: e.paginaId, paginaNumero: numeroPagina.get(e.paginaId) ?? 1, trecho: e.trecho, bbox: e.bbox ?? null })),
        }))
      : null,
  };
}

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Documento, HistoricoItem, LeituraDetalhe } from '../../src/contracts/index.js';
import { cadastrar, consultar, criarAmbiente, multipart, type Ambiente } from '../helpers.js';
import { gerarPdf, TEXTOS } from '../fixtures/documentos.js';

let amb: Ambiente;
beforeAll(async () => {
  amb = await criarAmbiente();
});
afterAll(() => amb.fechar());

async function enviar(auth: Record<string, string>, pdf: Buffer, nome = 'doc.pdf') {
  const mp = multipart([{ nome, dados: pdf, tipo: 'application/pdf' }]);
  const r = await amb.app.inject({ method: 'POST', url: '/documentos', headers: { ...auth, ...mp.headers }, payload: mp.payload });
  expect(r.statusCode, r.body).toBe(202);
  await amb.fila.ocioso();
  return r.json() as Documento;
}

describe('fluxo completo: contrato enviado pelo app, conferido no web', () => {
  let s: Awaited<ReturnType<typeof cadastrar>>;
  let doc: Documento;
  let leituraId: string;

  beforeAll(async () => {
    s = await cadastrar(amb.app, 'app');
  });

  it('UC002 — aceita o PDF, registra canal de origem e processa em segundo plano', async () => {
    const enviado = await enviar(s.auth, await gerarPdf(TEXTOS.contrato), 'contrato.pdf');
    expect(enviado.status).toBe('recebido');
    expect(enviado.canalOrigem).toBe('app');
    expect(enviado.totalPaginas).toBe(2);
    const r = await amb.app.inject({ method: 'GET', url: `/documentos/${enviado.id}`, headers: s.auth });
    doc = r.json();
    expect(doc.status).toBe('aguardando_confirmacao');
  });

  it('UC003 — sugere o tipo com confiança, sem gerar leitura antes da confirmação (RN003)', () => {
    expect(doc.classificacao).toMatchObject({ tipoSugerido: 'contrato', confianca: 'alta', tipoConfirmado: null, motivoRecusa: null });
    expect(doc.leituraId).toBeNull();
  });

  it('UC004 — após confirmar, gera a leitura e esconde os itens até o aviso (RN001)', async () => {
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${doc.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'contrato' } });
    expect(r.statusCode, r.body).toBe(200);
    leituraId = r.json().leituraId;
    await amb.fila.ocioso();
    const l = (await amb.app.inject({ method: 'GET', url: `/leituras/${leituraId}`, headers: s.auth })).json() as LeituraDetalhe;
    expect(l.status).toBe('concluida');
    expect(l.avisoPendente).toBe(true);
    expect(l.itens).toBeNull();
    expect(l.aviso.texto).toMatch(/não é parecer jurídico/);
    expect((await amb.app.inject({ method: 'GET', url: `/leituras/${leituraId}/pdf`, headers: s.auth })).statusCode).toBe(409);
  });

  it('HU09 — reconhecimento registra data/hora e libera as três camadas com trecho-fonte (HU05/HU08)', async () => {
    const r = await amb.app.inject({ method: 'POST', url: `/leituras/${leituraId}/aviso`, headers: s.auth, payload: {} });
    expect(r.statusCode, r.body).toBe(200);
    const l = r.json() as LeituraDetalhe;
    expect(l.aviso.reconhecidoEm).not.toBeNull();
    expect(l.titulo).toBe('Contrato de locação residencial');
    const itens = l.itens!;
    const multa = itens.find((i) => i.rubrica === 'multa')!;
    expect(multa).toMatchObject({ camada: 'risco', localizado: true, referencia: 'Cláusula 9ª' });
    expect(multa.evidencias[0]).toMatchObject({ paginaNumero: 2 });
    expect(multa.evidencias[0]!.bbox).not.toBeNull();
    for (const i of itens.filter((x) => x.localizado && x.camada !== 'pode_ignorar')) expect(i.evidencias.length).toBeGreaterThan(0);
    expect(l.totalRiscos).toBeGreaterThanOrEqual(3);
  });

  it('RN002 — nenhum item localizado de importa/risco sem evidência no banco', async () => {
    const r = await consultar(amb.db, sql`
      SELECT i.id FROM item_leitura i
       WHERE i.camada IN ('importa', 'risco') AND i.localizado
         AND NOT EXISTS (SELECT 1 FROM evidencia e WHERE e.item_id = i.id)`);
    expect(r).toHaveLength(0);
  });

  it('HU08 — imagem da página para destaque', async () => {
    const l = (await amb.app.inject({ method: 'GET', url: `/leituras/${leituraId}`, headers: s.auth })).json() as LeituraDetalhe;
    const r = await amb.app.inject({ method: 'GET', url: `/paginas/${l.paginas[1]!.id}/imagem`, headers: s.auth });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('image/png');
  });

  it('HU10 — o histórico é o mesmo no web, com canal de origem', async () => {
    const web = await amb.app.inject({ method: 'POST', url: '/auth/login', headers: { 'x-canal': 'web' }, payload: { email: s.email, senha: s.senha } });
    const authWeb = { authorization: `Bearer ${web.json().accessToken}`, 'x-canal': 'web' };
    const h = (await amb.app.inject({ method: 'GET', url: '/historico', headers: authWeb })).json() as HistoricoItem[];
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ leituraId, canalOrigem: 'app', tipo: 'contrato', status: 'concluido', avisoPendente: false });
    const busca = (await amb.app.inject({ method: 'GET', url: '/historico?busca=loca', headers: authWeb })).json();
    expect(busca).toHaveLength(1);
    expect((await amb.app.inject({ method: 'GET', url: '/historico?busca=bula', headers: authWeb })).json()).toHaveLength(0);
  });

  it('HU11 — exporta PDF da leitura', async () => {
    const r = await amb.app.inject({ method: 'GET', url: `/leituras/${leituraId}/pdf`, headers: s.auth });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(r.headers['content-disposition']).toMatch(/leitura-contrato-de-locacao/);
  });

  it('UC005 3a — outro titular não vê o recurso (404)', async () => {
    const outro = await cadastrar(amb.app);
    for (const url of [`/documentos/${doc.id}`, `/leituras/${leituraId}`, `/leituras/${leituraId}/pdf`]) {
      expect((await amb.app.inject({ method: 'GET', url, headers: outro.auth })).statusCode).toBe(404);
    }
    expect((await amb.app.inject({ method: 'DELETE', url: `/documentos/${doc.id}`, headers: outro.auth })).statusCode).toBe(404);
    expect((await amb.app.inject({ method: 'GET', url: '/historico', headers: outro.auth })).json()).toEqual([]);
  });

  it('HU03 — corrigir o tipo refaz a leitura no novo molde', async () => {
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${doc.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'conta_consumo' } });
    const novaId = r.json().leituraId;
    expect(novaId).not.toBe(leituraId);
    await amb.fila.ocioso();
    expect((await amb.app.inject({ method: 'GET', url: `/leituras/${leituraId}`, headers: s.auth })).statusCode).toBe(404);
    const nova = (await amb.app.inject({ method: 'GET', url: `/leituras/${novaId}`, headers: s.auth })).json() as LeituraDetalhe;
    expect(nova.tipo).toBe('conta_consumo');
    leituraId = novaId;
  });

  it('HU12 — excluir apaga leitura, evidências, páginas e arquivos', async () => {
    const r = await amb.app.inject({ method: 'DELETE', url: `/documentos/${doc.id}`, headers: s.auth });
    expect(r.statusCode).toBe(204);
    expect((await amb.app.inject({ method: 'GET', url: `/leituras/${leituraId}`, headers: s.auth })).statusCode).toBe(404);
    for (const t of ['documento', 'pagina', 'leitura', 'item_leitura', 'evidencia', 'classificacao']) {
      const c = await consultar<{ n: number }>(amb.db, sql.raw(`SELECT count(*)::int AS n FROM ${t}`));
      expect(c[0]!.n, t).toBe(0);
    }
    const docsDir = path.join(amb.storageDir, 'usuarios', s.usuario.id, 'documentos');
    expect(await readdir(docsDir).catch(() => [])).toEqual([]);
  });
});

describe('bula exige consentimento de dado de saúde (LGPD art. 11)', () => {
  it('bloqueia o aviso sem consentimento e libera com ele', async () => {
    const s = await cadastrar(amb.app);
    const d = await enviar(s.auth, await gerarPdf(TEXTOS.bula));
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${d.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'bula' } });
    const id = r.json().leituraId;
    await amb.fila.ocioso();
    const l = (await amb.app.inject({ method: 'GET', url: `/leituras/${id}`, headers: s.auth })).json() as LeituraDetalhe;
    expect(l.aviso.exigeConsentimentoSaude).toBe(true);
    expect((await amb.app.inject({ method: 'POST', url: `/leituras/${id}/aviso`, headers: s.auth, payload: {} })).statusCode).toBe(422);
    const ok = await amb.app.inject({ method: 'POST', url: `/leituras/${id}/aviso`, headers: s.auth, payload: { consentimentoSaude: true } });
    expect(ok.statusCode).toBe(200);
    const itens = (ok.json() as LeituraDetalhe).itens!;
    expect(itens.find((i) => i.rubrica === 'sinais_alerta')).toMatchObject({ camada: 'risco', localizado: true });
    // UC004.2 3a: nenhum imperativo clínico do sistema
    expect(itens.every((i) => !/^\s*(pare|aumente|tome)\b/i.test(i.texto ?? ''))).toBe(true);
  });
});

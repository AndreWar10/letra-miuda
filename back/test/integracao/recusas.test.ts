import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Documento, LeituraDetalhe } from '../../src/contracts/index.js';
import type { Extrator, PaginaExtraida } from '../../src/pipeline/extracao.js';
import { ProvedorHeuristico } from '../../src/pipeline/ia/heuristico.js';
import { FalhaIa, type ProvedorIa } from '../../src/pipeline/ia/tipos.js';
import { cadastrar, criarAmbiente, multipart, type Ambiente } from '../helpers.js';
import { gerarPdf, PNG_MINIMO, TEXTOS } from '../fixtures/documentos.js';

/** Extrator fake: devolve o texto/qualidade configurados, sem OCR. */
class ExtratorFake implements Extrator {
  proximo: { texto: string[]; qualidade: number } = { texto: TEXTOS.conta_consumo[0] as unknown as string[], qualidade: 0.9 };
  async contarPaginasPdf() {
    return 1;
  }
  async extrair(): Promise<PaginaExtraida[]> {
    const linhas = this.proximo.texto.map((t, i) => ({ id: `p1:l${i + 1}`, texto: t, bbox: { x: 0.1, y: 0.05 * (i + 1), w: 0.8, h: 0.03 } }));
    return [{ numero: 1, imagem: PNG_MINIMO, largura: 1, altura: 1, linhas, texto: this.proximo.texto.join('\n'), qualidade: this.proximo.qualidade }];
  }
}

class IaInstavel implements ProvedorIa {
  readonly modelo = 'instavel';
  falhar = true;
  private base = new ProvedorHeuristico();
  classificar: ProvedorIa['classificar'] = (l) => this.base.classificar(l);
  ler: ProvedorIa['ler'] = async (t, l) => {
    if (this.falhar) throw new FalhaIa('saída inválida');
    return this.base.ler(t, l);
  };
}

let amb: Ambiente;
const extrator = new ExtratorFake();
const ia = new IaInstavel();
let s: Awaited<ReturnType<typeof cadastrar>>;

beforeAll(async () => {
  amb = await criarAmbiente({ extrator, ia });
  s = await cadastrar(amb.app, 'app');
});
afterAll(() => amb.fechar());

async function enviarImagem(): Promise<Documento> {
  const mp = multipart([
    { nome: 'p1.png', dados: PNG_MINIMO, tipo: 'image/png' },
    { nome: 'p2.png', dados: PNG_MINIMO, tipo: 'image/png' },
  ]);
  const r = await amb.app.inject({ method: 'POST', url: '/documentos', headers: { ...s.auth, ...mp.headers }, payload: mp.payload });
  expect(r.statusCode, r.body).toBe(202);
  await amb.fila.ocioso();
  return (await amb.app.inject({ method: 'GET', url: `/documentos/${r.json().id}`, headers: s.auth })).json();
}

describe('validação do envio (UC002 4a)', () => {
  it('rejeita formato pelo conteúdo, não pela extensão', async () => {
    const mp = multipart([{ nome: 'contrato_foto.heic', dados: Buffer.from('ftypheic qualquer coisa'), tipo: 'image/jpeg' }]);
    const r = await amb.app.inject({ method: 'POST', url: '/documentos', headers: { ...s.auth, ...mp.headers }, payload: mp.payload });
    expect(r.statusCode).toBe(415);
    expect(r.json().mensagem).toMatch(/contrato_foto\.heic.*PDF, JPG ou PNG/);
  });

  it('rejeita PDF misturado com imagens', async () => {
    const mp = multipart([
      { nome: 'a.pdf', dados: await gerarPdf(TEXTOS.holerite), tipo: 'application/pdf' },
      { nome: 'b.png', dados: PNG_MINIMO, tipo: 'image/png' },
    ]);
    const r = await amb.app.inject({ method: 'POST', url: '/documentos', headers: { ...s.auth, ...mp.headers }, payload: mp.payload });
    expect(r.statusCode).toBe(400);
  });

  it('rejeita envio sem multipart', async () => {
    const r = await amb.app.inject({ method: 'POST', url: '/documentos', headers: s.auth, payload: { x: 1 } });
    expect(r.statusCode).toBe(400);
  });

  it('aceita várias imagens como páginas (HU01)', async () => {
    const d = await enviarImagem();
    expect(d.totalPaginas).toBe(1); // extrator fake devolve 1 página
    expect(d.status).toBe('aguardando_confirmacao');
  });
});

describe('recusas (RN004 / RN006)', () => {
  it('holerite: sugere o tipo e recusa, sem gerar leitura', async () => {
    extrator.proximo = { texto: TEXTOS.holerite[0] as unknown as string[], qualidade: 0.95 };
    const d = await enviarImagem();
    expect(d.status).toBe('recusado');
    expect(d.classificacao).toMatchObject({ tipoSugerido: 'holerite', motivoRecusa: 'tipo_nao_suportado' });
    expect(d.leituraId).toBeNull();
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${d.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'holerite' } });
    expect(r.statusCode).toBe(422);
    expect(r.json().mensagem).toMatch(/contrato, bula de medicamento e conta de consumo/);
  });

  it('imagem sem texto documental é recusada e não aceita escolha manual', async () => {
    extrator.proximo = { texto: ['gato'], qualidade: 0.9 };
    const d = await enviarImagem();
    expect(d.classificacao).toMatchObject({ motivoRecusa: 'sem_texto' });
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${d.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'contrato' } });
    expect(r.statusCode).toBe(409);
  });

  it('foto ilegível pede nova captura com o motivo', async () => {
    extrator.proximo = { texto: TEXTOS.conta_consumo[0] as unknown as string[], qualidade: 0.3 };
    const d = await enviarImagem();
    expect(d.status).toBe('recusado');
    expect(d.classificacao?.motivoRecusa).toBe('ilegivel');
    expect(d.classificacao?.mensagemRecusa).toMatch(/luz/);
  });

  it('"Não é nenhum desses" recusa sem aplicar molde', async () => {
    extrator.proximo = { texto: TEXTOS.conta_consumo[0] as unknown as string[], qualidade: 0.9 };
    const d = await enviarImagem();
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${d.id}/confirmar-tipo`, headers: s.auth, payload: { nenhum: true } });
    expect(r.json()).toMatchObject({ status: 'recusado', leituraId: null, classificacao: { motivoRecusa: 'nenhum_dos_tipos' } });
  });

  it('documento recusado por tipo pode ser escolhido manualmente ("É um desses tipos?")', async () => {
    extrator.proximo = { texto: ['Documento qualquer com texto suficiente para passar da verificação de quantidade mínima de caracteres.'], qualidade: 0.9 };
    const d = await enviarImagem();
    expect(d.classificacao).toMatchObject({ tipoSugerido: null, confianca: 'baixa', motivoRecusa: 'tipo_nao_suportado' });
    ia.falhar = false;
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${d.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'contrato' } });
    expect(r.statusCode).toBe(200);
    await amb.fila.ocioso();
    const l = (await amb.app.inject({ method: 'POST', url: `/leituras/${r.json().leituraId}/aviso`, headers: s.auth, payload: {} })).json() as LeituraDetalhe;
    // Nada a afirmar: todas as rubricas aparecem como não localizadas (RN002)
    expect(l.itens!.filter((i) => i.camada !== 'pode_ignorar').every((i) => !i.localizado)).toBe(true);
    ia.falhar = true;
  });
});

describe('falha do modelo (RNF005 / UC004 2b)', () => {
  it('marca falha sem texto improvisado e permite nova tentativa', async () => {
    extrator.proximo = { texto: TEXTOS.conta_consumo[0] as unknown as string[], qualidade: 0.9 };
    const d = await enviarImagem();
    ia.falhar = true;
    const r = await amb.app.inject({ method: 'POST', url: `/documentos/${d.id}/confirmar-tipo`, headers: s.auth, payload: { tipo: 'conta_consumo' } });
    const id = r.json().leituraId;
    await amb.fila.ocioso();
    let l = (await amb.app.inject({ method: 'GET', url: `/leituras/${id}`, headers: s.auth })).json() as LeituraDetalhe;
    expect(l.status).toBe('falha');
    expect(l.itens).toBeNull();

    ia.falhar = false;
    const t = await amb.app.inject({ method: 'POST', url: `/leituras/${id}/tentar-novamente`, headers: s.auth });
    expect(t.statusCode).toBe(200);
    await amb.fila.ocioso();
    l = (await amb.app.inject({ method: 'GET', url: `/leituras/${id}`, headers: s.auth })).json() as LeituraDetalhe;
    expect(l.status).toBe('concluida');
  });
});

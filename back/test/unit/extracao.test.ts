import { describe, expect, it } from 'vitest';
import { carregarConfig } from '../../src/config.js';
import { agruparEmLinhas, avaliarQualidade, ExtratorPadrao } from '../../src/pipeline/extracao.js';
import { gerarPdf, TEXTOS } from '../fixtures/documentos.js';

describe('agruparEmLinhas', () => {
  it('junta itens na mesma base e separa linhas diferentes, com bbox normalizada', () => {
    const linhas = agruparEmLinhas(
      [
        { str: 'mundo', x0: 60, x1: 100, topo: 90, base: 100 },
        { str: 'Olá', x0: 10, x1: 50, topo: 90, base: 100.5 },
        { str: 'Segunda linha', x0: 10, x1: 120, topo: 110, base: 120 },
      ],
      3,
      200,
      400,
    );
    expect(linhas.map((l) => [l.id, l.texto])).toEqual([
      ['p3:l1', 'Olá mundo'],
      ['p3:l2', 'Segunda linha'],
    ]);
    expect(linhas[0]!.bbox).toEqual({ x: 0.05, y: 0.225, w: 0.45, h: expect.closeTo(0.02625) });
  });
});

describe('avaliarQualidade (RN006)', () => {
  const bom = { texto: 'x'.repeat(200), qualidade: 0.9 };
  it('aceita documento legível', () => expect(avaliarQualidade([bom])).toEqual({ ok: true }));
  it('recusa imagem sem texto', () => expect(avaliarQualidade([{ texto: 'abc', qualidade: 0.9 }])).toMatchObject({ ok: false, motivo: 'sem_texto' }));
  it('recusa foto ilegível', () => expect(avaliarQualidade([{ ...bom, qualidade: 0.3 }])).toMatchObject({ ok: false, motivo: 'ilegivel' }));
  it('recusa quando faltam páginas declaradas ("Página 1 de 3")', () => {
    const r = avaliarQualidade([{ texto: `${'x'.repeat(100)} Página 1 de 3`, qualidade: 1 }]);
    expect(r).toMatchObject({ ok: false, motivo: 'ilegivel' });
    expect(!r.ok && r.mensagem).toMatch(/3 páginas/);
  });
});

describe('ExtratorPadrao com PDF real', () => {
  const extrator = new ExtratorPadrao(carregarConfig({ NODE_ENV: 'test' } as NodeJS.ProcessEnv));

  it('conta páginas, extrai linhas com posição e renderiza PNG', async () => {
    const pdf = await gerarPdf(TEXTOS.contrato);
    expect(await extrator.contarPaginasPdf(pdf)).toBe(2);
    const paginas = await extrator.extrair([{ dados: pdf, mime: 'application/pdf' }]);
    expect(paginas).toHaveLength(2);
    const p2 = paginas[1]!;
    expect(p2.numero).toBe(2);
    expect(p2.qualidade).toBe(1);
    expect(p2.imagem.subarray(1, 4).toString()).toBe('PNG');
    const multa = p2.linhas.find((l) => l.texto.includes('multa equivalente'))!;
    expect(multa.id).toMatch(/^p2:l\d+$/);
    expect(multa.bbox!.x).toBeGreaterThan(0);
    expect(multa.bbox!.y).toBeGreaterThan(0);
    expect(multa.bbox!.y + multa.bbox!.h).toBeLessThanOrEqual(1);
    // ordem de leitura preservada
    expect(p2.linhas[0]!.texto).toMatch(/^Cláusula 9ª/);
  });
});

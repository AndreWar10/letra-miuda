import { describe, expect, it } from 'vitest';
import { NAO_LOCALIZADO, RUBRICAS } from '../../src/contracts/index.js';
import type { SaidaLeitura } from '../../src/pipeline/ia/tipos.js';
import type { LinhaComPagina } from '../../src/pipeline/texto.js';
import { sanitizarClinico, validarLeitura } from '../../src/pipeline/validacao.js';

const L = (id: string, texto: string, pagina = 1): LinhaComPagina => ({ id, texto, pagina, bbox: { x: 0.1, y: 0.1, w: 0.8, h: 0.02 } });

const linhasConta = [
  L('p1:l1', 'Consumo do mês: 214 kWh = R$ 198,10'),
  L('p1:l2', 'Seguro Residencial (serviço adicional): R$ 12,90'),
  L('p1:l3', 'TOTAL A PAGAR: R$ 287,43'),
];

const item = (o: Partial<SaidaLeitura['itens'][number]>): SaidaLeitura['itens'][number] => ({
  camada: 'importa',
  rubrica: 'outro',
  titulo: 'Item',
  texto: null,
  referencia: null,
  localizado: true,
  evidencias: [],
  ...o,
});

describe('validarLeitura — RN002 fidelidade ao original', () => {
  it('mantém item com evidência verificável e calcula bbox/página', () => {
    const r = validarLeitura('conta_consumo', { titulo: 'Conta', itens: [item({ rubrica: 'total_pagar', titulo: 'Total a pagar: R$ 287,43', evidencias: [{ linha: 'p1:l3', trecho: 'TOTAL A PAGAR: R$ 287,43' }] })] }, linhasConta);
    const total = r.itens.find((i) => i.rubrica === 'total_pagar')!;
    expect(total.localizado).toBe(true);
    expect(total.evidencias).toHaveLength(1);
    expect(total.evidencias[0]!.paginaNumero).toBe(1);
    expect(total.evidencias[0]!.bbox).not.toBeNull();
  });

  it('item de risco sem trecho verificável vira "não localizado" (não é afirmado)', () => {
    const r = validarLeitura(
      'conta_consumo',
      { titulo: 'Conta', itens: [item({ camada: 'risco', rubrica: 'multa_juros', titulo: 'Multa de R$ 50,00', evidencias: [{ linha: 'p1:l9', trecho: 'Multa por atraso de R$ 50,00' }] })] },
      linhasConta,
    );
    const multa = r.itens.find((i) => i.rubrica === 'multa_juros')!;
    expect(multa.localizado).toBe(false);
    expect(multa.texto).toBe(NAO_LOCALIZADO);
    expect(multa.evidencias).toEqual([]);
    expect(r.descartados).toBe(1);
  });

  it('item com valor inventado (ausente no trecho) é rejeitado mesmo com trecho real', () => {
    const r = validarLeitura(
      'conta_consumo',
      { titulo: 'Conta', itens: [item({ rubrica: 'consumo', titulo: 'Consumo: R$ 250,00', evidencias: [{ linha: 'p1:l1', trecho: 'Consumo do mês: 214 kWh = R$ 198,10' }] })] },
      linhasConta,
    );
    expect(r.itens.find((i) => i.rubrica === 'consumo')!.localizado).toBe(false);
  });

  it('todo item localizado de importa/risco sai com ao menos uma evidência', () => {
    const r = validarLeitura(
      'conta_consumo',
      {
        titulo: 'Conta',
        itens: [
          item({ rubrica: 'consumo', titulo: 'Consumo: 214 kWh', evidencias: [{ linha: 'p1:l1', trecho: 'Consumo do mês: 214 kWh' }] }),
          item({ camada: 'risco', rubrica: 'servicos_adicionais', titulo: 'Seguro', evidencias: [] }),
        ],
      },
      linhasConta,
    );
    for (const i of r.itens.filter((x) => x.localizado && x.camada !== 'pode_ignorar')) expect(i.evidencias.length).toBeGreaterThan(0);
  });

  it('completa rubricas obrigatórias ausentes como "não localizado" (HU05/HU07)', () => {
    const r = validarLeitura('contrato', { titulo: 'Contrato', itens: [] }, []);
    expect(r.itens.map((i) => i.rubrica).sort()).toEqual(Object.keys(RUBRICAS.contrato).sort());
    expect(r.itens.every((i) => !i.localizado && i.texto === NAO_LOCALIZADO)).toBe(true);
  });

  it('não duplica "não localizado" quando a rubrica foi localizada', () => {
    const r = validarLeitura(
      'conta_consumo',
      {
        titulo: 'Conta',
        itens: [
          item({ rubrica: 'total_pagar', localizado: false }),
          item({ rubrica: 'total_pagar', titulo: 'Total', evidencias: [{ linha: 'p1:l3', trecho: 'TOTAL A PAGAR: R$ 287,43' }] }),
        ],
      },
      linhasConta,
    );
    expect(r.itens.filter((i) => i.rubrica === 'total_pagar')).toHaveLength(1);
  });

  it('ordena por camada: importa, risco, pode ignorar', () => {
    const r = validarLeitura(
      'conta_consumo',
      {
        titulo: 'Conta',
        itens: [
          item({ camada: 'pode_ignorar', rubrica: 'outro', titulo: 'Histórico' }),
          item({ camada: 'risco', rubrica: 'servicos_adicionais', titulo: 'Seguro R$ 12,90', evidencias: [{ linha: 'p1:l2', trecho: 'Seguro Residencial (serviço adicional): R$ 12,90' }] }),
        ],
      },
      linhasConta,
    );
    const camadas = r.itens.map((i) => i.camada);
    expect(camadas.indexOf('pode_ignorar')).toBeGreaterThan(camadas.lastIndexOf('risco'));
    expect(r.itens.map((i) => i.ordem)).toEqual(r.itens.map((_, i) => i));
  });
});

describe('RN001 — sem imperativo clínico na bula', () => {
  it('substitui ordem que não está na bula pela citação literal', () => {
    const r = sanitizarClinico('Pare o remédio se sentir tontura.', ['Reações adversas comuns: tontura e cansaço.']);
    expect(r).toMatch(/^A bula diz: “Reações adversas comuns/);
  });
  it('mantém texto quando a própria bula usa o verbo', () => {
    const texto = 'A bula informa: não tome com álcool.';
    expect(sanitizarClinico(texto, ['Não tome este medicamento com álcool.'])).toBe(texto);
  });
  it('mantém texto sem imperativos', () => {
    expect(sanitizarClinico('A bula informa que é indicado para hipertensão.', ['indicado para hipertensão'])).toBe('A bula informa que é indicado para hipertensão.');
  });
  it('é aplicado pela validação de bula', () => {
    const r = validarLeitura(
      'bula',
      {
        titulo: 'Bula',
        itens: [
          item({ camada: 'risco', rubrica: 'reacoes_adversas', titulo: 'Reações adversas', texto: 'Aumente a dose se não houver tontura.', evidencias: [{ linha: 'p1:l1', trecho: 'Reações adversas comuns: tontura e cansaço.' }] }),
        ],
      },
      [L('p1:l1', 'Reações adversas comuns: tontura e cansaço.')],
    );
    expect(r.itens.find((i) => i.rubrica === 'reacoes_adversas')!.texto).toMatch(/^A bula diz:/);
  });
});

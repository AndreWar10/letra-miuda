import { describe, expect, it } from 'vitest';
import { localizarTrecho, normalizar, trechoSustentado, unirBBox, valoresCitados, valoresSustentados, type LinhaComPagina } from '../../src/pipeline/texto.js';

const linha = (id: string, texto: string, pagina = 1, y = 0.1): LinhaComPagina => ({ id, texto, pagina, bbox: { x: 0.1, y, w: 0.5, h: 0.02 } });

describe('normalizar', () => {
  it('remove acentos, unifica aspas/traços e espaços', () => {
    expect(normalizar('  Cláusula 9ª — “Multa”\n  de  3 ')).toBe('clausula 9o - "multa" de 3');
  });
});

describe('trechoSustentado', () => {
  it('aceita citação literal com diferenças de acento e espaço', () => {
    expect(trechoSustentado('multa equivalente a 3 (tres) alugueis', 'ao pagamento de multa equivalente a 3 (três) aluguéis vigentes')).toBe(true);
  });
  it('tolera ruído pequeno de OCR', () => {
    expect(trechoSustentado('pagamento de multa equivalente a tres alugueis vigentes na epoca', 'pagamento de multa equivalente a tres alugueis vigentes na epcca')).toBe(true);
  });
  it('rejeita conteúdo inexistente no documento', () => {
    expect(trechoSustentado('multa de 10 alugueis', 'O imóvel destina-se a uso residencial.')).toBe(false);
  });
  it('rejeita trecho curto demais para ser verificável', () => {
    expect(trechoSustentado('a', 'a casa')).toBe(false);
  });
});

describe('localizarTrecho', () => {
  const linhas = [
    linha('p1:l1', 'Cláusula 9ª — A devolução do imóvel antes do término do prazo sujeitará o LOCATÁRIO', 1, 0.1),
    linha('p1:l2', 'ao pagamento de multa equivalente a 3 (três) aluguéis vigentes à época da infração.', 1, 0.13),
    linha('p2:l1', 'Cláusula 12ª — Fica eleito o foro da comarca de Franca/SP.', 2, 0.2),
  ];

  it('encontra trecho que atravessa duas linhas a partir da linha citada', () => {
    const r = localizarTrecho('sujeitará o LOCATÁRIO ao pagamento de multa', 'p1:l1', linhas);
    expect(r?.pagina).toBe(1);
    expect(r?.linhas.map((l) => l.id)).toEqual(['p1:l1', 'p1:l2']);
  });

  it('corrige a linha quando o modelo cita o id errado', () => {
    const r = localizarTrecho('foro da comarca de Franca/SP', 'p1:l1', linhas);
    expect(r?.pagina).toBe(2);
    expect(r?.linhas[0]?.id).toBe('p2:l1');
  });

  it('não junta linhas de páginas diferentes', () => {
    expect(localizarTrecho('à época da infração. Cláusula 12ª', null, linhas)).toBeNull();
  });
});

describe('unirBBox', () => {
  it('une caixas e ignora nulas', () => {
    expect(unirBBox([{ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }, null, { x: 0.2, y: 0.15, w: 0.3, h: 0.1 }])).toEqual({ x: 0.1, y: 0.1, w: 0.4, h: expect.closeTo(0.15) });
    expect(unirBBox([null])).toBeNull();
  });
});

describe('valores (RN002: só valores presentes no documento)', () => {
  it('extrai dinheiro, porcentagem, datas e kWh', () => {
    expect(valoresCitados('Total R$ 1.287,43 com 2% de multa até 15/10/2026 e 214 kWh')).toEqual(['1.287,43', '2%', '15/10/2026', '214kwh']);
  });
  it('reprova item com valor que não está nos trechos', () => {
    expect(valoresSustentados('Multa de R$ 99,90', ['Multa e juros: R$ 12,48'])).toBe(false);
    expect(valoresSustentados('Multa de R$ 12,48', ['Multa e juros: R$ 12,48'])).toBe(true);
  });
});

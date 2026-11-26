import { describe, expect, it } from 'vitest';
import { calcularConfianca, melhorPorMarcadores } from '../../src/pipeline/marcadores.js';
import { TEXTOS } from '../fixtures/documentos.js';

const texto = (t: keyof typeof TEXTOS) => TEXTOS[t].flat().join('\n');

describe('classificação por marcadores (UC003)', () => {
  it.each(['contrato', 'bula', 'conta_consumo', 'holerite'] as const)('reconhece %s', (tipo) => {
    expect(melhorPorMarcadores(texto(tipo)).tipo).toBe(tipo);
  });

  it('não sugere tipo sem marcadores suficientes', () => {
    expect(melhorPorMarcadores('Lista de compras: arroz, feijão, café.').tipo).toBeNull();
  });
});

describe('calcularConfianca', () => {
  it('alta quando modelo e marcadores concordam', () => {
    expect(calcularConfianca('contrato', texto('contrato'))).toBe('alta');
  });
  it('baixa quando o modelo diverge dos marcadores', () => {
    expect(calcularConfianca('bula', texto('contrato'))).toBe('baixa');
  });
  it('baixa sem tipo sugerido', () => {
    expect(calcularConfianca(null, texto('contrato'))).toBe('baixa');
  });
  it('média com pouca evidência textual', () => {
    expect(calcularConfianca('contrato', 'CONTRATO DE prestação. Cláusula única.')).toBe('media');
  });
});

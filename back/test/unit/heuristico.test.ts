import { describe, expect, it } from 'vitest';
import { ProvedorHeuristico } from '../../src/pipeline/ia/heuristico.js';
import { saidaLeituraSchema } from '../../src/pipeline/ia/tipos.js';
import type { LinhaComPagina } from '../../src/pipeline/texto.js';
import { validarLeitura } from '../../src/pipeline/validacao.js';
import { TEXTOS } from '../fixtures/documentos.js';

const linhasDe = (paginas: readonly (readonly string[])[]): LinhaComPagina[] =>
  paginas.flatMap((ls, p) => ls.map((texto, i) => ({ id: `p${p + 1}:l${i + 1}`, texto, pagina: p + 1, bbox: null })));

describe('ProvedorHeuristico', () => {
  const ia = new ProvedorHeuristico();

  it('classifica pelos marcadores e devolve "outro" sem marcadores', async () => {
    expect((await ia.classificar(linhasDe(TEXTOS.bula))).tipo).toBe('bula');
    expect((await ia.classificar([{ id: 'p1:l1', texto: 'bom dia' }])).tipo).toBe('outro');
  });

  it('produz saída no esquema fixo e que sobrevive à validação (contrato)', async () => {
    const linhas = linhasDe(TEXTOS.contrato);
    const saida = await ia.ler('contrato', linhas);
    expect(saidaLeituraSchema.safeParse(saida).success).toBe(true);
    const v = validarLeitura('contrato', saida, linhas);
    expect(v.descartados).toBe(0);
    const multa = v.itens.find((i) => i.rubrica === 'multa')!;
    expect(multa).toMatchObject({ camada: 'risco', localizado: true, referencia: 'Cláusula 9ª' });
    expect(multa.evidencias[0]!.paginaNumero).toBe(2);
    expect(v.titulo).toBe('Contrato de locação residencial');
  });

  it('conta de consumo: serviço adicional e mora em risco; histórico em pode ignorar', async () => {
    const linhas = linhasDe(TEXTOS.conta_consumo);
    const v = validarLeitura('conta_consumo', await ia.ler('conta_consumo', linhas), linhas);
    expect(v.itens.find((i) => i.rubrica === 'servicos_adicionais')).toMatchObject({ camada: 'risco', localizado: true });
    expect(v.itens.find((i) => i.rubrica === 'multa_juros')).toMatchObject({ camada: 'risco', localizado: true });
    expect(v.itens.some((i) => i.camada === 'pode_ignorar')).toBe(true);
    expect(v.titulo).toBe('Conta de energia');
  });
});

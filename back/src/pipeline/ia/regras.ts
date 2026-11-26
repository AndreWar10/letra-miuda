import type { Camada } from '../../contracts/index.js';
import type { TipoAtivo } from './tipos.js';

/** Camada padrão de cada rubrica obrigatória (orienta o modelo e o provedor heurístico). */
export const CAMADA_DA_RUBRICA: Record<TipoAtivo, Record<string, Camada>> = {
  contrato: {
    valor: 'importa',
    prazo: 'importa',
    multa: 'risco',
    reajuste: 'risco',
    garantias: 'risco',
    rescisao: 'risco',
    foro: 'importa',
  },
  bula: {
    indicacao: 'importa',
    posologia: 'importa',
    contraindicacoes: 'risco',
    sinais_alerta: 'risco',
    reacoes_adversas: 'risco',
  },
  conta_consumo: {
    total_pagar: 'importa',
    vencimento: 'importa',
    consumo: 'importa',
    tributos: 'importa',
    multa_juros: 'risco',
    servicos_adicionais: 'risco',
  },
};

/** Orientações específicas por tipo, usadas no prompt do modelo. */
export const ORIENTACAO_TIPO: Record<TipoAtivo, string> = {
  contrato:
    'Destaque valor, prazo, multa, reajuste, garantias, rescisão e foro. Cláusulas que impõem ônus ao contratante/locatário vão para "risco". Cite a cláusula em "referencia" (ex.: "Cláusula 9ª").',
  bula:
    'Siga as seções da bula destinada ao paciente: para que serve, como usar (posologia, quando presente), quando não usar (contraindicações) e sinais que exigem procurar atendimento. Material técnico para profissionais (farmacocinética, propriedades farmacológicas, estudos) vai para "pode_ignorar". NUNCA escreva ordens clínicas ("pare", "aumente a dose", "tome"): apenas transponha o que a bula afirma, como "A bula informa que...".',
  conta_consumo:
    'Separe consumo, tributos e encargos, multa e juros e serviços adicionais. Use SOMENTE valores e rubricas impressos na fatura. Serviços adicionais (seguros, assinaturas, doações) e encargos de mora vão para "risco". Histórico de consumo, dados do medidor e mensagens institucionais vão para "pode_ignorar".',
};

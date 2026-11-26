/**
 * Vocabulário de domínio do Letra Miúda, compartilhado entre API e web.
 * O app Flutter espelha estes valores em lib/core/dominio.dart.
 */

export const CANAIS = ['app', 'web'] as const;
export type Canal = (typeof CANAIS)[number];

export const TIPOS_DOCUMENTAIS = ['contrato', 'bula', 'conta_consumo', 'holerite', 'edital'] as const;
export type TipoDocumental = (typeof TIPOS_DOCUMENTAIS)[number];

/** Tipos ativos no MVP (RN004). Holerite e edital existem no catálogo, desligados. */
export const TIPOS_ATIVOS: readonly TipoDocumental[] = ['contrato', 'bula', 'conta_consumo'];

export const CAMADAS = ['importa', 'risco', 'pode_ignorar'] as const;
export type Camada = (typeof CAMADAS)[number];

export const CONFIANCAS = ['alta', 'media', 'baixa'] as const;
export type Confianca = (typeof CONFIANCAS)[number];

export const STATUS_DOCUMENTO = [
  'recebido',
  'extraindo',
  'aguardando_confirmacao',
  'processando',
  'concluido',
  'recusado',
  'falha',
] as const;
export type StatusDocumento = (typeof STATUS_DOCUMENTO)[number];

export const STATUS_LEITURA = ['processando', 'concluida', 'falha'] as const;
export type StatusLeitura = (typeof STATUS_LEITURA)[number];

export const MOTIVOS_RECUSA = ['tipo_nao_suportado', 'sem_texto', 'ilegivel', 'nenhum_dos_tipos'] as const;
export type MotivoRecusa = (typeof MOTIVOS_RECUSA)[number];

export const NOMES_TIPO: Record<TipoDocumental, string> = {
  contrato: 'Contrato',
  bula: 'Bula de medicamento',
  conta_consumo: 'Conta de consumo',
  holerite: 'Holerite',
  edital: 'Edital',
};

export const DESCRICAO_TIPO: Partial<Record<TipoDocumental, string>> = {
  contrato: 'locação, adesão de serviço',
  bula: 'bula de medicamento',
  conta_consumo: 'energia, água, telefone/internet',
};

export const NOMES_CAMADA: Record<Camada, string> = {
  importa: 'O que importa',
  risco: 'O que é risco',
  pode_ignorar: 'Pode ignorar na 1ª leitura',
};

/** Limites de envio (HU02, RNF001). */
export const LIMITES_ENVIO = {
  maxBytes: 20 * 1024 * 1024,
  maxPaginas: 30,
  mimeTypes: ['application/pdf', 'image/jpeg', 'image/png'] as const,
} as const;

/** Versões dos textos legais aceitos (consentimento versionado). */
export const VERSOES_TEXTO = {
  politica_privacidade: '2026.1',
  aviso_limite_profissional: '2026.1',
  dado_saude: '2026.1',
} as const;

/** Aviso de limite profissional por tipo (RN001 / HU09). */
export const AVISO_POR_TIPO: Record<'contrato' | 'bula' | 'conta_consumo', string> = {
  contrato:
    'Esta leitura é um apoio para entender o documento. Ela não é parecer jurídico e não substitui um advogado ou a Defensoria Pública. Tudo o que aparece vem do próprio contrato, com o trecho original para você conferir.',
  bula:
    'Esta leitura é um apoio para entender a bula. Ela não é orientação médica ou farmacêutica e não substitui consulta a um profissional de saúde. Nunca altere o uso de um medicamento por causa dela. Tudo o que aparece vem da própria bula, com o trecho original.',
  conta_consumo:
    'Esta leitura é um apoio para conferir a fatura. Ela não substitui orientação da distribuidora, do Procon ou de um contador. Valores e rubricas vêm só do documento enviado.',
};

/** Rubricas obrigatórias de cada esquema (v1.0). Ausentes viram "não localizado no documento". */
export const RUBRICAS: Record<'contrato' | 'bula' | 'conta_consumo', Record<string, string>> = {
  contrato: {
    valor: 'Valor',
    prazo: 'Prazo de vigência',
    multa: 'Multa',
    reajuste: 'Reajuste',
    garantias: 'Garantias',
    rescisao: 'Rescisão',
    foro: 'Foro',
  },
  bula: {
    indicacao: 'Para que serve',
    posologia: 'Como usar',
    contraindicacoes: 'Quando não usar',
    sinais_alerta: 'Sinais que exigem atendimento',
    reacoes_adversas: 'Reações adversas',
  },
  conta_consumo: {
    total_pagar: 'Total a pagar',
    vencimento: 'Vencimento',
    consumo: 'Consumo',
    tributos: 'Tributos e contribuições',
    multa_juros: 'Multa e juros',
    servicos_adicionais: 'Serviços adicionais',
  },
};

export const NAO_LOCALIZADO = 'Não localizado no documento.';

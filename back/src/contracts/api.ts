import { z } from 'zod';
import { CAMADAS, CANAIS, CONFIANCAS, MOTIVOS_RECUSA, STATUS_DOCUMENTO, STATUS_LEITURA, TIPOS_DOCUMENTAIS } from './dominio.js';

/* ---------- Auth / conta ---------- */

export const senhaSchema = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres.')
  .max(128)
  .regex(/[A-Za-zÀ-ÿ]/, 'A senha precisa ter ao menos uma letra.')
  .regex(/\d/, 'A senha precisa ter ao menos um número.');

export const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido.').max(254);

export const cadastroSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome.').max(120),
  email: emailSchema,
  senha: senhaSchema,
  aceitePolitica: z.literal(true, { message: 'É preciso aceitar a política de privacidade.' }),
});
export type CadastroInput = z.infer<typeof cadastroSchema>;

export const loginSchema = z.object({ email: emailSchema, senha: z.string().min(1).max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(10).optional() });

export const esqueciSenhaSchema = z.object({ email: emailSchema });
export const redefinirSenhaSchema = z.object({ token: z.string().min(10), senha: senhaSchema });

export const usuarioSchema = z.object({ id: z.string().uuid(), nome: z.string(), email: z.string() });
export type Usuario = z.infer<typeof usuarioSchema>;

export const sessaoRespostaSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiraEm: z.string(),
  usuario: usuarioSchema,
});
export type SessaoResposta = z.infer<typeof sessaoRespostaSchema>;

export const atualizarContaSchema = z
  .object({ nome: z.string().trim().min(2).max(120).optional(), email: emailSchema.optional() })
  .refine((v) => v.nome !== undefined || v.email !== undefined, 'Nada para alterar.');

export const excluirContaSchema = z.object({ senha: z.string().min(1) });

/* ---------- Documentos ---------- */

export const canalSchema = z.enum(CANAIS);
export const tipoSchema = z.enum(TIPOS_DOCUMENTAIS);

export const classificacaoSchema = z.object({
  tipoSugerido: tipoSchema.nullable(),
  confianca: z.enum(CONFIANCAS),
  tipoConfirmado: tipoSchema.nullable(),
  motivoRecusa: z.enum(MOTIVOS_RECUSA).nullable(),
  mensagemRecusa: z.string().nullable(),
});
export type Classificacao = z.infer<typeof classificacaoSchema>;

export const documentoSchema = z.object({
  id: z.string().uuid(),
  canalOrigem: canalSchema,
  status: z.enum(STATUS_DOCUMENTO),
  totalPaginas: z.number().int(),
  criadoEm: z.string(),
  classificacao: classificacaoSchema.nullable(),
  leituraId: z.string().uuid().nullable(),
});
export type Documento = z.infer<typeof documentoSchema>;

export const confirmarTipoSchema = z.union([
  z.object({ tipo: tipoSchema }),
  z.object({ nenhum: z.literal(true) }),
]);
export type ConfirmarTipoInput = z.infer<typeof confirmarTipoSchema>;

/* ---------- Leituras ---------- */

export const bboxSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type BBox = z.infer<typeof bboxSchema>;

export const evidenciaSchema = z.object({
  id: z.string().uuid(),
  paginaId: z.string().uuid(),
  paginaNumero: z.number().int(),
  trecho: z.string(),
  bbox: bboxSchema.nullable(),
});
export type Evidencia = z.infer<typeof evidenciaSchema>;

export const itemLeituraSchema = z.object({
  id: z.string().uuid(),
  camada: z.enum(CAMADAS),
  rubrica: z.string(),
  titulo: z.string(),
  texto: z.string().nullable(),
  localizado: z.boolean(),
  referencia: z.string().nullable(),
  evidencias: z.array(evidenciaSchema),
});
export type ItemLeitura = z.infer<typeof itemLeituraSchema>;

/** Linha do histórico (UC005). Inclui documentos ainda sem leitura, para retomar a confirmação. */
export const historicoItemSchema = z.object({
  documentoId: z.string().uuid(),
  leituraId: z.string().uuid().nullable(),
  titulo: z.string(),
  tipo: tipoSchema.nullable(),
  canalOrigem: canalSchema,
  status: z.enum(STATUS_DOCUMENTO),
  criadoEm: z.string(),
  totalRiscos: z.number().int(),
  avisoPendente: z.boolean(),
});
export type HistoricoItem = z.infer<typeof historicoItemSchema>;

export const leituraDetalheSchema = z.object({
  id: z.string().uuid(),
  documentoId: z.string().uuid(),
  titulo: z.string(),
  tipo: tipoSchema,
  canalOrigem: canalSchema,
  status: z.enum(STATUS_LEITURA),
  criadoEm: z.string(),
  totalRiscos: z.number().int(),
  avisoPendente: z.boolean(),
  totalPaginas: z.number().int(),
  paginas: z.array(z.object({ id: z.string().uuid(), numero: z.number().int(), largura: z.number().nullable(), altura: z.number().nullable() })),
  aviso: z.object({ texto: z.string(), reconhecidoEm: z.string().nullable(), exigeConsentimentoSaude: z.boolean() }),
  /** null enquanto o aviso não for reconhecido (RN001) ou a leitura não estiver concluída. */
  itens: z.array(itemLeituraSchema).nullable(),
  modeloIa: z.string(),
});
export type LeituraDetalhe = z.infer<typeof leituraDetalheSchema>;

export const reconhecerAvisoSchema = z.object({ consentimentoSaude: z.boolean().optional() });

export const erroSchema = z.object({ erro: z.string(), mensagem: z.string(), campos: z.record(z.string(), z.string()).optional() });
export type ErroApi = z.infer<typeof erroSchema>;

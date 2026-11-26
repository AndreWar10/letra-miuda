/**
 * Esquema relacional do Letra Miúda (PostgreSQL).
 * Espelha o Apêndice A do TCC, com os ajustes apontados na análise:
 *  - pagina.linhas/largura/altura: linhas numeradas do OCR com bbox (destaque visual e validação RN002);
 *  - leitura.titulo e item_leitura.referencia: exibidos no histórico e nos itens ("Cláusula 9ª");
 *  - token_recuperacao: recuperação de senha por e-mail (RNF003);
 *  - log_acesso SEM FK: registros de acesso que sobrevivem à exclusão (Marco Civil, art. 15);
 *  - status da leitura como enum.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { BBox } from '../contracts/index.js';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const canalEnum = pgEnum('canal_enum', ['app', 'web']);
export const statusEnum = pgEnum('status_enum', [
  'recebido',
  'extraindo',
  'aguardando_confirmacao',
  'processando',
  'concluido',
  'recusado',
  'falha',
]);
export const statusLeituraEnum = pgEnum('status_leitura_enum', ['processando', 'concluida', 'falha']);
export const camadaEnum = pgEnum('camada_enum', ['importa', 'risco', 'pode_ignorar']);
export const consentEnum = pgEnum('consent_enum', ['politica_privacidade', 'aviso_limite_profissional', 'dado_saude']);

export const usuario = pgTable(
  'usuario',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: varchar('nome', { length: 120 }).notNull(),
    email: varchar('email', { length: 254 }).notNull(),
    senhaHash: text('senha_hash').notNull(),
    criadoEm: ts('criado_em').notNull().defaultNow(),
    atualizadoEm: ts('atualizado_em').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('usuario_email_uq').on(sql`lower(${t.email})`)],
);

export const sessao = pgTable(
  'sessao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id, { onDelete: 'cascade' }),
    canal: canalEnum('canal').notNull(),
    refreshTokenHash: text('refresh_token_hash').notNull(),
    criadaEm: ts('criada_em').notNull().defaultNow(),
    expiraEm: ts('expira_em').notNull(),
    revogadaEm: ts('revogada_em'),
  },
  (t) => [uniqueIndex('sessao_refresh_uq').on(t.refreshTokenHash), index('sessao_usuario_idx').on(t.usuarioId)],
);

export const tokenRecuperacao = pgTable('token_recuperacao', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuario.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  criadoEm: ts('criado_em').notNull().defaultNow(),
  expiraEm: ts('expira_em').notNull(),
  usadoEm: ts('usado_em'),
});

export const consentimento = pgTable('consentimento', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuario.id, { onDelete: 'cascade' }),
  tipo: consentEnum('tipo').notNull(),
  versaoTexto: varchar('versao_texto', { length: 20 }).notNull(),
  canal: canalEnum('canal').notNull(),
  aceitoEm: ts('aceito_em').notNull().defaultNow(),
  revogadoEm: ts('revogado_em'),
});

/** Sem FK para usuário de propósito: precisa sobreviver à exclusão da conta (Lei 12.965/2014, art. 15). */
export const logAcesso = pgTable(
  'log_acesso',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioRef: uuid('usuario_ref'),
    evento: varchar('evento', { length: 40 }).notNull(),
    ip: varchar('ip', { length: 64 }),
    canal: canalEnum('canal'),
    em: ts('em').notNull().defaultNow(),
  },
  (t) => [index('log_acesso_em_idx').on(t.em)],
);

export const tipoDocumental = pgTable('tipo_documental', {
  codigo: varchar('codigo', { length: 20 }).primaryKey(),
  nome: varchar('nome', { length: 60 }).notNull(),
  ativo: boolean('ativo').notNull().default(false),
  versaoEsquema: varchar('versao_esquema', { length: 10 }).notNull(),
});

export const documento = pgTable(
  'documento',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuario.id, { onDelete: 'cascade' }),
    canalOrigem: canalEnum('canal_origem').notNull(),
    nomeOriginal: varchar('nome_original', { length: 255 }),
    mimeType: varchar('mime_type', { length: 60 }).notNull(),
    tamanhoBytes: integer('tamanho_bytes').notNull(),
    totalPaginas: smallint('total_paginas').notNull(),
    status: statusEnum('status').notNull().default('recebido'),
    criadoEm: ts('criado_em').notNull().defaultNow(),
    expiraEm: ts('expira_em'),
  },
  (t) => [
    index('documento_usuario_idx').on(t.usuarioId, t.criadoEm.desc()),
    check('documento_tamanho_ck', sql`${t.tamanhoBytes} > 0`),
    check('documento_paginas_ck', sql`${t.totalPaginas} BETWEEN 1 AND 30`),
  ],
);

export interface LinhaExtraida {
  /** Identificador estável citado pelo modelo, ex.: "p2:l14". */
  id: string;
  texto: string;
  /** Caixa normalizada (0..1) relativa à página. */
  bbox: BBox | null;
}

export const pagina = pgTable(
  'pagina',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentoId: uuid('documento_id').notNull().references(() => documento.id, { onDelete: 'cascade' }),
    numero: smallint('numero').notNull(),
    storageKey: text('storage_key').notNull(),
    largura: integer('largura'),
    altura: integer('altura'),
    textoExtraido: text('texto_extraido'),
    linhas: jsonb('linhas').$type<LinhaExtraida[]>(),
    qualidadeOcr: numeric('qualidade_ocr', { precision: 3, scale: 2, mode: 'number' }),
  },
  (t) => [
    unique('pagina_documento_numero_uq').on(t.documentoId, t.numero),
    check('pagina_numero_ck', sql`${t.numero} >= 1`),
    check('pagina_qualidade_ck', sql`${t.qualidadeOcr} BETWEEN 0 AND 1`),
  ],
);

export const classificacao = pgTable(
  'classificacao',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentoId: uuid('documento_id').notNull().references(() => documento.id, { onDelete: 'cascade' }),
    tipoSugerido: varchar('tipo_sugerido', { length: 20 }).references(() => tipoDocumental.codigo),
    confianca: varchar('confianca', { length: 5 }).notNull(),
    tipoConfirmado: varchar('tipo_confirmado', { length: 20 }).references(() => tipoDocumental.codigo),
    confirmadoEm: ts('confirmado_em'),
    motivoRecusa: text('motivo_recusa'),
    criadoEm: ts('criado_em').notNull().defaultNow(),
  },
  (t) => [
    index('classificacao_documento_idx').on(t.documentoId, t.criadoEm.desc()),
    check('classificacao_confianca_ck', sql`${t.confianca} IN ('alta', 'media', 'baixa')`),
    check('classificacao_confirmacao_ck', sql`${t.tipoConfirmado} IS NULL OR ${t.confirmadoEm} IS NOT NULL`),
  ],
);

export const leitura = pgTable('leitura', {
  id: uuid('id').primaryKey().defaultRandom(),
  // UNIQUE: uma leitura por documento. Correção de tipo / nova tentativa apaga e recria na mesma transação.
  documentoId: uuid('documento_id')
    .notNull()
    .unique()
    .references(() => documento.id, { onDelete: 'cascade' }),
  tipoCodigo: varchar('tipo_codigo', { length: 20 })
    .notNull()
    .references(() => tipoDocumental.codigo),
  versaoEsquema: varchar('versao_esquema', { length: 10 }).notNull(),
  modeloIa: varchar('modelo_ia', { length: 60 }).notNull(),
  titulo: varchar('titulo', { length: 160 }),
  status: statusLeituraEnum('status').notNull().default('processando'),
  avisoReconhecidoEm: ts('aviso_reconhecido_em'),
  criadaEm: ts('criada_em').notNull().defaultNow(),
  concluidaEm: ts('concluida_em'),
});

export const itemLeitura = pgTable(
  'item_leitura',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    leituraId: uuid('leitura_id').notNull().references(() => leitura.id, { onDelete: 'cascade' }),
    camada: camadaEnum('camada').notNull(),
    rubrica: varchar('rubrica', { length: 60 }).notNull(),
    titulo: varchar('titulo', { length: 160 }).notNull(),
    texto: text('texto'),
    referencia: varchar('referencia', { length: 80 }),
    localizado: boolean('localizado').notNull().default(true),
    ordem: smallint('ordem').notNull().default(0),
  },
  (t) => [index('item_leitura_leitura_idx').on(t.leituraId, t.ordem)],
);

export const evidencia = pgTable(
  'evidencia',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id').notNull().references(() => itemLeitura.id, { onDelete: 'cascade' }),
    paginaId: uuid('pagina_id').notNull().references(() => pagina.id, { onDelete: 'cascade' }),
    trecho: text('trecho').notNull(),
    inicio: integer('inicio'),
    fim: integer('fim'),
    bbox: jsonb('bbox').$type<BBox>(),
  },
  (t) => [
    index('evidencia_item_idx').on(t.itemId),
    check('evidencia_posicao_ck', sql`${t.inicio} IS NULL OR ${t.fim} IS NULL OR ${t.fim} > ${t.inicio}`),
  ],
);

export const schema = {
  usuario,
  sessao,
  tokenRecuperacao,
  consentimento,
  logAcesso,
  tipoDocumental,
  documento,
  pagina,
  classificacao,
  leitura,
  itemLeitura,
  evidencia,
};

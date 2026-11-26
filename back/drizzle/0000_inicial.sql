CREATE TYPE "public"."camada_enum" AS ENUM('importa', 'risco', 'pode_ignorar');--> statement-breakpoint
CREATE TYPE "public"."canal_enum" AS ENUM('app', 'web');--> statement-breakpoint
CREATE TYPE "public"."consent_enum" AS ENUM('politica_privacidade', 'aviso_limite_profissional', 'dado_saude');--> statement-breakpoint
CREATE TYPE "public"."status_enum" AS ENUM('recebido', 'extraindo', 'aguardando_confirmacao', 'processando', 'concluido', 'recusado', 'falha');--> statement-breakpoint
CREATE TYPE "public"."status_leitura_enum" AS ENUM('processando', 'concluida', 'falha');--> statement-breakpoint
CREATE TABLE "classificacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documento_id" uuid NOT NULL,
	"tipo_sugerido" varchar(20),
	"confianca" varchar(5) NOT NULL,
	"tipo_confirmado" varchar(20),
	"confirmado_em" timestamp with time zone,
	"motivo_recusa" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "classificacao_confianca_ck" CHECK ("classificacao"."confianca" IN ('alta', 'media', 'baixa')),
	CONSTRAINT "classificacao_confirmacao_ck" CHECK ("classificacao"."tipo_confirmado" IS NULL OR "classificacao"."confirmado_em" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "consentimento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"tipo" "consent_enum" NOT NULL,
	"versao_texto" varchar(20) NOT NULL,
	"canal" "canal_enum" NOT NULL,
	"aceito_em" timestamp with time zone DEFAULT now() NOT NULL,
	"revogado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "documento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"canal_origem" "canal_enum" NOT NULL,
	"nome_original" varchar(255),
	"mime_type" varchar(60) NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"total_paginas" smallint NOT NULL,
	"status" "status_enum" DEFAULT 'recebido' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp with time zone,
	CONSTRAINT "documento_tamanho_ck" CHECK ("documento"."tamanho_bytes" > 0),
	CONSTRAINT "documento_paginas_ck" CHECK ("documento"."total_paginas" BETWEEN 1 AND 30)
);
--> statement-breakpoint
CREATE TABLE "evidencia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"pagina_id" uuid NOT NULL,
	"trecho" text NOT NULL,
	"inicio" integer,
	"fim" integer,
	"bbox" jsonb,
	CONSTRAINT "evidencia_posicao_ck" CHECK ("evidencia"."inicio" IS NULL OR "evidencia"."fim" IS NULL OR "evidencia"."fim" > "evidencia"."inicio")
);
--> statement-breakpoint
CREATE TABLE "item_leitura" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"leitura_id" uuid NOT NULL,
	"camada" "camada_enum" NOT NULL,
	"rubrica" varchar(60) NOT NULL,
	"titulo" varchar(160) NOT NULL,
	"texto" text,
	"referencia" varchar(80),
	"localizado" boolean DEFAULT true NOT NULL,
	"ordem" smallint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leitura" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documento_id" uuid NOT NULL,
	"tipo_codigo" varchar(20) NOT NULL,
	"versao_esquema" varchar(10) NOT NULL,
	"modelo_ia" varchar(60) NOT NULL,
	"titulo" varchar(160),
	"status" "status_leitura_enum" DEFAULT 'processando' NOT NULL,
	"aviso_reconhecido_em" timestamp with time zone,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluida_em" timestamp with time zone,
	CONSTRAINT "leitura_documento_id_unique" UNIQUE("documento_id")
);
--> statement-breakpoint
CREATE TABLE "log_acesso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_ref" uuid,
	"evento" varchar(40) NOT NULL,
	"ip" varchar(64),
	"canal" "canal_enum",
	"em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pagina" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documento_id" uuid NOT NULL,
	"numero" smallint NOT NULL,
	"storage_key" text NOT NULL,
	"largura" integer,
	"altura" integer,
	"texto_extraido" text,
	"linhas" jsonb,
	"qualidade_ocr" numeric(3, 2),
	CONSTRAINT "pagina_documento_numero_uq" UNIQUE("documento_id","numero"),
	CONSTRAINT "pagina_numero_ck" CHECK ("pagina"."numero" >= 1),
	CONSTRAINT "pagina_qualidade_ck" CHECK ("pagina"."qualidade_ocr" BETWEEN 0 AND 1)
);
--> statement-breakpoint
CREATE TABLE "sessao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"canal" "canal_enum" NOT NULL,
	"refresh_token_hash" text NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogada_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tipo_documental" (
	"codigo" varchar(20) PRIMARY KEY NOT NULL,
	"nome" varchar(60) NOT NULL,
	"ativo" boolean DEFAULT false NOT NULL,
	"versao_esquema" varchar(10) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "token_recuperacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"usado_em" timestamp with time zone,
	CONSTRAINT "token_recuperacao_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "usuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" varchar(120) NOT NULL,
	"email" varchar(254) NOT NULL,
	"senha_hash" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "classificacao" ADD CONSTRAINT "classificacao_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classificacao" ADD CONSTRAINT "classificacao_tipo_sugerido_tipo_documental_codigo_fk" FOREIGN KEY ("tipo_sugerido") REFERENCES "public"."tipo_documental"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classificacao" ADD CONSTRAINT "classificacao_tipo_confirmado_tipo_documental_codigo_fk" FOREIGN KEY ("tipo_confirmado") REFERENCES "public"."tipo_documental"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimento" ADD CONSTRAINT "consentimento_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidencia" ADD CONSTRAINT "evidencia_item_id_item_leitura_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."item_leitura"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidencia" ADD CONSTRAINT "evidencia_pagina_id_pagina_id_fk" FOREIGN KEY ("pagina_id") REFERENCES "public"."pagina"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_leitura" ADD CONSTRAINT "item_leitura_leitura_id_leitura_id_fk" FOREIGN KEY ("leitura_id") REFERENCES "public"."leitura"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leitura" ADD CONSTRAINT "leitura_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leitura" ADD CONSTRAINT "leitura_tipo_codigo_tipo_documental_codigo_fk" FOREIGN KEY ("tipo_codigo") REFERENCES "public"."tipo_documental"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagina" ADD CONSTRAINT "pagina_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessao" ADD CONSTRAINT "sessao_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "token_recuperacao" ADD CONSTRAINT "token_recuperacao_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "classificacao_documento_idx" ON "classificacao" USING btree ("documento_id","criado_em" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "documento_usuario_idx" ON "documento" USING btree ("usuario_id","criado_em" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "evidencia_item_idx" ON "evidencia" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "item_leitura_leitura_idx" ON "item_leitura" USING btree ("leitura_id","ordem");--> statement-breakpoint
CREATE INDEX "log_acesso_em_idx" ON "log_acesso" USING btree ("em");--> statement-breakpoint
CREATE UNIQUE INDEX "sessao_refresh_uq" ON "sessao" USING btree ("refresh_token_hash");--> statement-breakpoint
CREATE INDEX "sessao_usuario_idx" ON "sessao" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX "usuario_email_uq" ON "usuario" USING btree (lower("email"));
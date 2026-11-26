import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().default(3333),
  LOG_LEVEL: z.string().default('info'),

  /** pg = PostgreSQL real (Docker/produção); pglite = Postgres embarcado em disco (dev sem Docker). */
  DB_DRIVER: z.enum(['pg', 'pglite']).default('pg'),
  DATABASE_URL: z.string().default('postgres://letra:letra@localhost:5432/letra_miuda'),
  PGLITE_DIR: z.string().default('./.pglite'),
  MIGRATE_ON_START: bool.default(true),

  JWT_SECRET: z.string().min(32).default('dev-only-secret-troque-em-producao-0123456789'),
  ACCESS_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TTL_DIAS: z.coerce.number().int().positive().default(30),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:8080'),
  WEB_URL: z.string().default('http://localhost:5173'),
  RATE_LIMIT: bool.default(true),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./.storage'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('letra-miuda'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),

  /** memoria = fila em processo (dev/testes); pgboss = fila durável no Postgres. */
  QUEUE_DRIVER: z.enum(['memoria', 'pgboss']).default('memoria'),
  RUN_WORKER: bool.default(true),

  /** auto = Gemini se houver chave; senão o provedor heurístico local (determinístico). */
  AI_PROVIDER: z.enum(['auto', 'gemini', 'heuristico']).default('auto'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  OCR_LANG: z.string().default('por'),
  OCR_CACHE_DIR: z.string().default('./.tesseract-cache'),

  RETENCAO_DIAS: z.coerce.number().int().positive().default(180),

  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('Letra Miúda <nao-responda@letramiuda.app>'),
});

export type Config = z.infer<typeof envSchema>;

export function carregarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = envSchema.safeParse(env);
  if (!r.success) {
    throw new Error(`Configuração inválida:\n${z.prettifyError(r.error)}`);
  }
  if (r.data.NODE_ENV === 'production' && r.data.JWT_SECRET.startsWith('dev-only')) {
    throw new Error('JWT_SECRET precisa ser definido em produção.');
  }
  return r.data;
}

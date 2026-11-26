import Fastify, { type FastifyServerOptions } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { hasZodFastifySchemaValidationErrors, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { LIMITES_ENVIO } from './contracts/index.js';
import type { Deps } from './deps.js';
import { AppError } from './lib/erros.js';
import { authPlugin } from './modulos/auth/plugin.js';
import { authRotas } from './modulos/auth/rotas.js';
import { contaRotas } from './modulos/conta/rotas.js';
import { documentosRotas } from './modulos/documentos/rotas.js';
import { leiturasRotas } from './modulos/leituras/rotas.js';

export async function criarApp(deps: Deps, opts: FastifyServerOptions = {}) {
  const app = Fastify({
    trustProxy: true,
    bodyLimit: 1024 * 1024,
    logger: {
      level: deps.config.LOG_LEVEL,
      // RNF008: log de erro não guarda documento, senha nem tokens.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.senha', '*.refreshToken', '*.token'],
      ...(deps.config.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } } } : {}),
    },
    ...opts,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: deps.config.CORS_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposedHeaders: ['content-disposition'],
  });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: LIMITES_ENVIO.maxBytes, files: LIMITES_ENVIO.maxPaginas, fields: 5 } });
  if (deps.config.RATE_LIMIT) await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  app.setErrorHandler((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      const campos: Record<string, string> = {};
      for (const v of err.validation) {
        const campo = (v.instancePath || '').replace(/^\//, '').replace(/\//g, '.') || 'geral';
        campos[campo] ??= v.message ?? 'Valor inválido.';
      }
      return reply.code(400).send({ erro: 'validacao', mensagem: Object.values(campos)[0] ?? 'Dados inválidos.', campos });
    }
    if (err instanceof AppError) {
      return reply.code(err.status).send({ erro: err.codigo, mensagem: err.message, ...(err.campos ? { campos: err.campos } : {}) });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) {
      return reply.code(429).send({ erro: 'muitas_tentativas', mensagem: 'Muitas tentativas. Espere um minuto e tente de novo.' });
    }
    if (status && status < 500) {
      return reply.code(status).send({ erro: 'requisicao_invalida', mensagem: 'Não foi possível processar o pedido.' });
    }
    req.log.error({ err }, 'erro inesperado');
    return reply.code(500).send({ erro: 'interno', mensagem: 'Algo deu errado do nosso lado. Tente de novo em instantes.' });
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ erro: 'nao_encontrado', mensagem: 'Rota não encontrada.' }));

  app.get('/saude', async () => ({ ok: true, ia: deps.ia.modelo }));

  await app.register(authPlugin, { deps });
  await app.register(async (s) => authRotas(s, deps));
  await app.register(async (s) => contaRotas(s, deps));
  await app.register(async (s) => documentosRotas(s, deps));
  await app.register(async (s) => leiturasRotas(s, deps));

  return app;
}

import { and, eq, gt, isNull } from 'drizzle-orm';
import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Canal } from '../../contracts/index.js';
import { sessao } from '../../db/schema.js';
import type { Deps } from '../../deps.js';
import { naoAutorizado } from '../../lib/erros.js';
import { verificarAccessToken } from './seguranca.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: { usuarioId: string; sessaoId: string; canal: Canal };
  }
  interface FastifyInstance {
    autenticar: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

/** Canal do cliente (RN008: cada registro mostra o canal de origem). */
export const canalDaRequisicao = (req: FastifyRequest): Canal => (req.headers['x-canal'] === 'app' ? 'app' : 'web');

/**
 * Autenticação: valida o JWT e confere no banco que a sessão segue ativa,
 * para que logout e exclusão de conta derrubem o acesso imediatamente (RNF003).
 */
export const authPlugin = fp<{ deps: Deps }>(async (app, { deps }) => {
  app.decorateRequest('auth', null as unknown as FastifyRequest['auth']);
  app.decorate('autenticar', async (req: FastifyRequest) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw naoAutorizado('Entre na sua conta para continuar.');
    const claims = await verificarAccessToken(deps.config.JWT_SECRET, header.slice(7));
    if (!claims) throw naoAutorizado();
    const [s] = await deps.db
      .select({ id: sessao.id })
      .from(sessao)
      .where(and(eq(sessao.id, claims.sid), eq(sessao.usuarioId, claims.sub), isNull(sessao.revogadaEm), gt(sessao.expiraEm, new Date())));
    if (!s) throw naoAutorizado();
    req.auth = { usuarioId: claims.sub, sessaoId: claims.sid, canal: claims.canal };
  });
});

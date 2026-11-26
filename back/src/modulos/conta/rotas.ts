import { and, desc, eq, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { atualizarContaSchema, excluirContaSchema, usuarioSchema } from '../../contracts/index.js';
import { consentimento, usuario } from '../../db/schema.js';
import type { Deps } from '../../deps.js';
import { AppError, conflito, naoEncontrado } from '../../lib/erros.js';
import { prefixoUsuario } from '../../infra/storage.js';
import { registrarAcesso } from '../auth/rotas.js';
import { verificarSenha } from '../auth/seguranca.js';

export async function contaRotas(app: FastifyInstance, deps: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = deps;
  app.addHook('onRequest', app.autenticar);

  r.get('/conta', { schema: { response: { 200: usuarioSchema } } }, async (req) => {
    const [u] = await db.select().from(usuario).where(eq(usuario.id, req.auth.usuarioId));
    if (!u) throw naoEncontrado('Conta');
    return { id: u.id, nome: u.nome, email: u.email };
  });

  r.patch('/conta', { schema: { body: atualizarContaSchema, response: { 200: usuarioSchema } } }, async (req) => {
    if (req.body.email) {
      const [outro] = await db
        .select({ id: usuario.id })
        .from(usuario)
        .where(and(sql`lower(${usuario.email}) = ${req.body.email}`, ne(usuario.id, req.auth.usuarioId)));
      if (outro) throw conflito('email_em_uso', 'Este e-mail já está em uso por outra conta.');
    }
    const [u] = await db
      .update(usuario)
      .set({ ...req.body, atualizadoEm: new Date() })
      .where(eq(usuario.id, req.auth.usuarioId))
      .returning();
    return { id: u!.id, nome: u!.nome, email: u!.email };
  });

  r.get(
    '/conta/consentimentos',
    {
      schema: {
        response: {
          200: z.array(z.object({ tipo: z.string(), versaoTexto: z.string(), canal: z.string(), aceitoEm: z.string() })),
        },
      },
    },
    async (req) => {
      const lista = await db
        .select()
        .from(consentimento)
        .where(eq(consentimento.usuarioId, req.auth.usuarioId))
        .orderBy(desc(consentimento.aceitoEm));
      return lista.map((c) => ({ tipo: c.tipo, versaoTexto: c.versaoTexto, canal: c.canal, aceitoEm: c.aceitoEm.toISOString() }));
    },
  );

  /**
   * UC001/A2 — exclusão da conta: exige a senha atual, remove arquivos do storage e,
   * por CASCADE, todos os registros do titular nos dois canais. Só o log de acesso permanece (Marco Civil).
   */
  r.delete('/conta', { schema: { body: excluirContaSchema } }, async (req, reply) => {
    const [u] = await db.select().from(usuario).where(eq(usuario.id, req.auth.usuarioId));
    if (!u) throw naoEncontrado('Conta');
    if (!(await verificarSenha(u.senhaHash, req.body.senha))) {
      throw new AppError(403, 'senha_incorreta', 'Senha incorreta. A conta não foi excluída.');
    }
    await deps.storage.removerPrefixo(prefixoUsuario(u.id));
    await db.delete(usuario).where(eq(usuario.id, u.id));
    await registrarAcesso(db, req, 'conta_excluida', u.id);
    return reply.code(204).send();
  });
}

import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  cadastroSchema,
  esqueciSenhaSchema,
  loginSchema,
  redefinirSenhaSchema,
  refreshSchema,
  sessaoRespostaSchema,
  VERSOES_TEXTO,
  type Canal,
} from '../../contracts/index.js';
import { consentimento, logAcesso, sessao, tokenRecuperacao, usuario } from '../../db/schema.js';
import type { Db } from '../../db/client.js';
import type { Deps } from '../../deps.js';
import { AppError, conflito, naoAutorizado } from '../../lib/erros.js';
import { canalDaRequisicao } from './plugin.js';
import {
  emitirAccessToken,
  hashParaComparacaoCega,
  hashSenha,
  sha256,
  tokenAleatorio,
  verificarSenha,
} from './seguranca.js';

export const COOKIE_REFRESH = 'lm_refresh';

export async function registrarAcesso(db: Db, req: FastifyRequest, evento: string, usuarioRef: string | null) {
  await db.insert(logAcesso).values({ usuarioRef, evento, ip: req.ip, canal: canalDaRequisicao(req) });
}

async function abrirSessao(deps: Deps, usuarioId: string, canal: Canal) {
  const refreshToken = tokenAleatorio();
  const [s] = await deps.db
    .insert(sessao)
    .values({
      usuarioId,
      canal,
      refreshTokenHash: sha256(refreshToken),
      expiraEm: new Date(Date.now() + deps.config.REFRESH_TTL_DIAS * 86_400_000),
    })
    .returning({ id: sessao.id });
  const acesso = await emitirAccessToken(deps.config.JWT_SECRET, { sub: usuarioId, sid: s!.id, canal }, deps.config.ACCESS_TTL_MIN);
  return { refreshToken, accessToken: acesso.token, expiraEm: acesso.expiraEm.toISOString() };
}

function definirCookie(deps: Deps, reply: FastifyReply, canal: Canal, refreshToken: string) {
  if (canal !== 'web') return;
  reply.setCookie(COOKIE_REFRESH, refreshToken, {
    httpOnly: true,
    sameSite: 'strict',
    secure: deps.config.NODE_ENV === 'production',
    path: '/auth',
    maxAge: deps.config.REFRESH_TTL_DIAS * 86_400,
  });
}

export async function authRotas(app: FastifyInstance, deps: Deps) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db } = deps;
  const limiteAuth = { rateLimit: { max: 10, timeWindow: '1 minute' } }; // ignorado se o rate-limit estiver desligado

  /** UC001 — cadastro com aceite da política de privacidade e do aviso de limite profissional. */
  r.post(
    '/auth/cadastro',
    { schema: { body: cadastroSchema, response: { 201: sessaoRespostaSchema } }, config: limiteAuth },
    async (req, reply) => {
      const canal = canalDaRequisicao(req);
      const { nome, email, senha } = req.body;
      const [existente] = await db.select({ id: usuario.id }).from(usuario).where(sql`lower(${usuario.email}) = ${email}`);
      if (existente) throw conflito('email_em_uso', 'Já existe uma conta com este e-mail. Entre com sua senha.');

      const senhaHash = await hashSenha(senha);
      const novo = await db.transaction(async (tx) => {
        const [u] = await tx.insert(usuario).values({ nome, email, senhaHash }).returning();
        await tx.insert(consentimento).values([
          { usuarioId: u!.id, tipo: 'politica_privacidade', versaoTexto: VERSOES_TEXTO.politica_privacidade, canal },
          { usuarioId: u!.id, tipo: 'aviso_limite_profissional', versaoTexto: VERSOES_TEXTO.aviso_limite_profissional, canal },
        ]);
        return u!;
      });
      const s = await abrirSessao(deps, novo.id, canal);
      definirCookie(deps, reply, canal, s.refreshToken);
      await registrarAcesso(db, req, 'cadastro', novo.id);
      return reply.code(201).send({ ...s, usuario: { id: novo.id, nome: novo.nome, email: novo.email } });
    },
  );

  r.post('/auth/login', { schema: { body: loginSchema, response: { 200: sessaoRespostaSchema } }, config: limiteAuth }, async (req, reply) => {
    const canal = canalDaRequisicao(req);
    const [u] = await db.select().from(usuario).where(sql`lower(${usuario.email}) = ${req.body.email}`);
    let ok = false;
    if (u) ok = await verificarSenha(u.senhaHash, req.body.senha);
    else await verificarSenha(await hashParaComparacaoCega(), req.body.senha); // tempo constante
    if (!u || !ok) {
      await registrarAcesso(db, req, 'login_falho', u?.id ?? null);
      throw new AppError(401, 'credenciais_invalidas', 'E-mail ou senha incorretos.');
    }
    const s = await abrirSessao(deps, u.id, canal);
    definirCookie(deps, reply, canal, s.refreshToken);
    await registrarAcesso(db, req, 'login', u.id);
    return { ...s, usuario: { id: u.id, nome: u.nome, email: u.email } };
  });

  /** Rotação de refresh token. Reuso de token já rotacionado revoga todas as sessões (detecção de roubo). */
  r.post('/auth/refresh', { schema: { body: refreshSchema.nullish(), response: { 200: sessaoRespostaSchema } } }, async (req, reply) => {
    const token = req.body?.refreshToken ?? req.cookies[COOKIE_REFRESH];
    if (!token) throw naoAutorizado();
    const [s] = await db.select().from(sessao).where(eq(sessao.refreshTokenHash, sha256(token)));
    if (!s) throw naoAutorizado();
    if (s.revogadaEm) {
      await db.update(sessao).set({ revogadaEm: new Date() }).where(and(eq(sessao.usuarioId, s.usuarioId), isNull(sessao.revogadaEm)));
      await registrarAcesso(db, req, 'refresh_reutilizado', s.usuarioId);
      throw naoAutorizado();
    }
    if (s.expiraEm < new Date()) throw naoAutorizado();
    const [u] = await db.select().from(usuario).where(eq(usuario.id, s.usuarioId));
    if (!u) throw naoAutorizado();
    await db.update(sessao).set({ revogadaEm: new Date() }).where(eq(sessao.id, s.id));
    const nova = await abrirSessao(deps, u.id, s.canal);
    definirCookie(deps, reply, s.canal, nova.refreshToken);
    return { ...nova, usuario: { id: u.id, nome: u.nome, email: u.email } };
  });

  r.post('/auth/logout', { onRequest: [app.autenticar] }, async (req, reply) => {
    await db.update(sessao).set({ revogadaEm: new Date() }).where(eq(sessao.id, req.auth.sessaoId));
    reply.clearCookie(COOKIE_REFRESH, { path: '/auth' });
    await registrarAcesso(db, req, 'logout', req.auth.usuarioId);
    return reply.code(204).send();
  });

  /** Sempre 204, exista ou não a conta (evita enumeração de e-mails). */
  r.post('/auth/esqueci-senha', { schema: { body: esqueciSenhaSchema }, config: limiteAuth }, async (req, reply) => {
    const [u] = await db.select().from(usuario).where(sql`lower(${usuario.email}) = ${req.body.email}`);
    if (u) {
      const token = tokenAleatorio();
      await db.insert(tokenRecuperacao).values({ usuarioId: u.id, tokenHash: sha256(token), expiraEm: new Date(Date.now() + 3_600_000) });
      const link = `${deps.config.WEB_URL}/redefinir-senha?token=${encodeURIComponent(token)}`;
      await deps.mailer.enviar({
        para: u.email,
        assunto: 'Letra Miúda — redefinir senha',
        texto: `Olá, ${u.nome}.\n\nPara criar uma nova senha, acesse (válido por 1 hora):\n${link}\n\nSe não foi você, ignore este e-mail.`,
      });
      await registrarAcesso(db, req, 'recuperacao_solicitada', u.id);
    }
    return reply.code(204).send();
  });

  r.post('/auth/redefinir-senha', { schema: { body: redefinirSenhaSchema }, config: limiteAuth }, async (req, reply) => {
    const [t] = await db
      .select()
      .from(tokenRecuperacao)
      .where(and(eq(tokenRecuperacao.tokenHash, sha256(req.body.token)), isNull(tokenRecuperacao.usadoEm), gt(tokenRecuperacao.expiraEm, new Date())));
    if (!t) throw new AppError(400, 'token_invalido', 'Este link expirou ou já foi usado. Peça um novo.');
    const senhaHash = await hashSenha(req.body.senha);
    await db.transaction(async (tx) => {
      await tx.update(usuario).set({ senhaHash, atualizadoEm: new Date() }).where(eq(usuario.id, t.usuarioId));
      await tx.update(tokenRecuperacao).set({ usadoEm: new Date() }).where(eq(tokenRecuperacao.id, t.id));
      await tx.update(sessao).set({ revogadaEm: new Date() }).where(and(eq(sessao.usuarioId, t.usuarioId), isNull(sessao.revogadaEm)));
    });
    await registrarAcesso(db, req, 'senha_redefinida', t.usuarioId);
    return reply.code(204).send();
  });
}

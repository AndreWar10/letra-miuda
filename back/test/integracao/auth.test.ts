import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { consentimento, logAcesso } from '../../src/db/schema.js';
import { cadastrar, criarAmbiente, type Ambiente } from '../helpers.js';

let amb: Ambiente;
beforeAll(async () => {
  amb = await criarAmbiente();
});
afterAll(() => amb.fechar());

describe('cadastro (UC001)', () => {
  it('cria conta, devolve sessão e registra consentimentos versionados', async () => {
    const s = await cadastrar(amb.app);
    expect(s.accessToken).toBeTruthy();
    expect(s.usuario.nome).toBe('Ana Teste');
    const cons = await amb.db.select().from(consentimento).where(eq(consentimento.usuarioId, s.usuario.id));
    expect(cons.map((c) => c.tipo).sort()).toEqual(['aviso_limite_profissional', 'politica_privacidade']);
    expect(cons.every((c) => c.versaoTexto && c.canal === 'web')).toBe(true);
  });

  it('exige aceite da política de privacidade (8a)', async () => {
    const r = await amb.app.inject({ method: 'POST', url: '/auth/cadastro', payload: { nome: 'X Y', email: 'a@b.com', senha: 'senhaForte1', aceitePolitica: false } });
    expect(r.statusCode).toBe(400);
    expect(r.json().campos).toHaveProperty('aceitePolitica');
  });

  it('recusa senha fraca indicando o campo (4a)', async () => {
    const r = await amb.app.inject({ method: 'POST', url: '/auth/cadastro', payload: { nome: 'X Y', email: 'b@b.com', senha: 'fraca', aceitePolitica: true } });
    expect(r.statusCode).toBe(400);
    expect(r.json().campos.senha).toMatch(/8 caracteres/);
  });

  it('e-mail já cadastrado, sem diferenciar maiúsculas (5a)', async () => {
    const s = await cadastrar(amb.app);
    const r = await amb.app.inject({
      method: 'POST',
      url: '/auth/cadastro',
      payload: { nome: 'Outra', email: s.email.toUpperCase(), senha: 'senhaForte1', aceitePolitica: true },
    });
    expect(r.statusCode).toBe(409);
    expect(r.json().erro).toBe('email_em_uso');
  });
});

describe('login, refresh e logout (RNF003)', () => {
  it('mesma conta entra no web e no app (RN008)', async () => {
    const s = await cadastrar(amb.app, 'web');
    const r = await amb.app.inject({ method: 'POST', url: '/auth/login', headers: { 'x-canal': 'app' }, payload: { email: s.email, senha: s.senha } });
    expect(r.statusCode).toBe(200);
    expect(r.json().usuario.id).toBe(s.usuario.id);
  });

  it('senha errada → 401 genérico e log de acesso', async () => {
    const s = await cadastrar(amb.app);
    const r = await amb.app.inject({ method: 'POST', url: '/auth/login', payload: { email: s.email, senha: 'errada123' } });
    expect(r.statusCode).toBe(401);
    expect(r.json().mensagem).toBe('E-mail ou senha incorretos.');
    const logs = await amb.db.select().from(logAcesso).where(eq(logAcesso.usuarioRef, s.usuario.id));
    expect(logs.some((l) => l.evento === 'login_falho')).toBe(true);
  });

  it('web recebe refresh em cookie httpOnly', async () => {
    const s = await cadastrar(amb.app);
    const r = await amb.app.inject({ method: 'POST', url: '/auth/login', headers: { 'x-canal': 'web' }, payload: { email: s.email, senha: s.senha } });
    const cookie = r.cookies.find((c) => c.name === 'lm_refresh');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.path).toBe('/auth');
    const r2 = await amb.app.inject({ method: 'POST', url: '/auth/refresh', cookies: { lm_refresh: cookie!.value } });
    expect(r2.statusCode).toBe(200);
  });

  it('rotaciona refresh e detecta reuso revogando todas as sessões', async () => {
    const s = await cadastrar(amb.app, 'app');
    const r1 = await amb.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: s.refreshToken } });
    expect(r1.statusCode).toBe(200);
    const novo = r1.json();
    const reuso = await amb.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: s.refreshToken } });
    expect(reuso.statusCode).toBe(401);
    const r3 = await amb.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: novo.refreshToken } });
    expect(r3.statusCode).toBe(401);
  });

  it('logout invalida o access token imediatamente', async () => {
    const s = await cadastrar(amb.app);
    expect((await amb.app.inject({ method: 'GET', url: '/conta', headers: s.auth })).statusCode).toBe(200);
    expect((await amb.app.inject({ method: 'POST', url: '/auth/logout', headers: s.auth })).statusCode).toBe(204);
    expect((await amb.app.inject({ method: 'GET', url: '/conta', headers: s.auth })).statusCode).toBe(401);
  });

  it('rota protegida sem token → 401', async () => {
    const r = await amb.app.inject({ method: 'GET', url: '/historico' });
    expect(r.statusCode).toBe(401);
  });
});

describe('recuperação de senha', () => {
  it('envia link, redefine a senha, derruba sessões e não reaproveita o token', async () => {
    const s = await cadastrar(amb.app);
    const r = await amb.app.inject({ method: 'POST', url: '/auth/esqueci-senha', payload: { email: s.email } });
    expect(r.statusCode).toBe(204);
    const email = amb.mailer.enviados.at(-1)!;
    expect(email.para).toBe(s.email);
    const token = decodeURIComponent(email.texto.match(/token=([^\s]+)/)![1]!);

    const ok = await amb.app.inject({ method: 'POST', url: '/auth/redefinir-senha', payload: { token, senha: 'novaSenha9' } });
    expect(ok.statusCode).toBe(204);
    expect((await amb.app.inject({ method: 'GET', url: '/conta', headers: s.auth })).statusCode).toBe(401);
    const login = await amb.app.inject({ method: 'POST', url: '/auth/login', payload: { email: s.email, senha: 'novaSenha9' } });
    expect(login.statusCode).toBe(200);
    const de_novo = await amb.app.inject({ method: 'POST', url: '/auth/redefinir-senha', payload: { token, senha: 'outraSenha9' } });
    expect(de_novo.statusCode).toBe(400);
  });

  it('não revela se o e-mail existe', async () => {
    const antes = amb.mailer.enviados.length;
    const r = await amb.app.inject({ method: 'POST', url: '/auth/esqueci-senha', payload: { email: 'ninguem@exemplo.com' } });
    expect(r.statusCode).toBe(204);
    expect(amb.mailer.enviados.length).toBe(antes);
  });
});

describe('conta', () => {
  it('consulta e altera dados (A1)', async () => {
    const s = await cadastrar(amb.app);
    const r = await amb.app.inject({ method: 'PATCH', url: '/conta', headers: s.auth, payload: { nome: 'Ana Souza' } });
    expect(r.json().nome).toBe('Ana Souza');
  });
});

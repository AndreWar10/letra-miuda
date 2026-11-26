import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { documento, logAcesso } from '../../src/db/schema.js';
import { expurgarVencidos } from '../../src/pipeline/servico.js';
import { cadastrar, consultar, criarAmbiente, multipart, type Ambiente } from '../helpers.js';
import { gerarPdf, TEXTOS } from '../fixtures/documentos.js';

let amb: Ambiente;
beforeAll(async () => {
  amb = await criarAmbiente();
});
afterAll(() => amb.fechar());

async function enviarContrato(auth: Record<string, string>) {
  const mp = multipart([{ nome: 'c.pdf', dados: await gerarPdf(TEXTOS.contrato), tipo: 'application/pdf' }]);
  const r = await amb.app.inject({ method: 'POST', url: '/documentos', headers: { ...auth, ...mp.headers }, payload: mp.payload });
  await amb.fila.ocioso();
  return r.json().id as string;
}

describe('exclusão da conta (UC001 A2 / RNF004)', () => {
  it('exige a senha atual', async () => {
    const s = await cadastrar(amb.app);
    const r = await amb.app.inject({ method: 'DELETE', url: '/conta', headers: s.auth, payload: { senha: 'errada' } });
    expect(r.statusCode).toBe(403);
  });

  it('remove todos os registros e arquivos do titular, mantendo só o log de acesso', async () => {
    const s = await cadastrar(amb.app);
    const outro = await cadastrar(amb.app);
    await enviarContrato(s.auth);
    const docOutro = await enviarContrato(outro.auth);

    const r = await amb.app.inject({ method: 'DELETE', url: '/conta', headers: s.auth, payload: { senha: s.senha } });
    expect(r.statusCode).toBe(204);

    for (const t of ['usuario', 'sessao', 'consentimento', 'documento', 'token_recuperacao']) {
      const c = await consultar<{ n: number }>(amb.db, sql.raw(`SELECT count(*)::int AS n FROM ${t} WHERE ${t === 'usuario' ? 'id' : 'usuario_id'} = '${s.usuario.id}'`));
      expect(c[0]!.n, t).toBe(0);
    }
    expect(await readdir(path.join(amb.storageDir, 'usuarios', s.usuario.id)).catch(() => 'apagado')).toBe('apagado');
    const logs = await amb.db.select().from(logAcesso).where(eq(logAcesso.usuarioRef, s.usuario.id));
    expect(logs.some((l) => l.evento === 'conta_excluida')).toBe(true);
    // sessões encerradas
    expect((await amb.app.inject({ method: 'GET', url: '/conta', headers: s.auth })).statusCode).toBe(401);
    // dados de outra pessoa intactos
    expect((await amb.app.inject({ method: 'GET', url: `/documentos/${docOutro}`, headers: outro.auth })).statusCode).toBe(200);
  });
});

describe('retenção mínima', () => {
  it('expurga documentos vencidos do banco e do storage', async () => {
    const s = await cadastrar(amb.app);
    const id = await enviarContrato(s.auth);
    await amb.db.update(documento).set({ expiraEm: new Date(Date.now() - 1000) }).where(eq(documento.id, id));
    expect(await expurgarVencidos(amb.deps)).toBeGreaterThanOrEqual(1);
    expect((await amb.app.inject({ method: 'GET', url: `/documentos/${id}`, headers: s.auth })).statusCode).toBe(404);
    expect(await readdir(path.join(amb.storageDir, 'usuarios', s.usuario.id, 'documentos', id)).catch(() => 'apagado')).toBe('apagado');
  });
});

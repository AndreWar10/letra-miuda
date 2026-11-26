import { describe, expect, it, vi } from 'vitest';
import { ClienteApi, ErroRequisicao } from '../lib/api';

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

describe('ClienteApi', () => {
  it('envia canal web, token e cookies', async () => {
    const f = vi.fn().mockResolvedValue(json(200, { id: '1', nome: 'Ana', email: 'a@b.com' }));
    const c = new ClienteApi('http://api', f);
    c.definirToken('abc');
    await c.conta();
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('http://api/conta');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer abc');
    expect(new Headers(init.headers).get('x-canal')).toBe('web');
  });

  it('renova a sessão no 401 e repete a chamada uma vez', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json(401, { erro: 'nao_autorizado', mensagem: 'x' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'novo', refreshToken: 'r', expiraEm: '', usuario: {} }))
      .mockResolvedValueOnce(json(200, []));
    const c = new ClienteApi('http://api', f);
    c.definirToken('velho');
    await expect(c.historico()).resolves.toEqual([]);
    expect(f.mock.calls[1]![0]).toBe('http://api/auth/refresh');
    expect(new Headers(f.mock.calls[2]![1].headers).get('authorization')).toBe('Bearer novo');
  });

  it('avisa quando a sessão expirou de vez', async () => {
    const f = vi.fn().mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(401, {})).mockResolvedValue(json(401, {}));
    const c = new ClienteApi('http://api', f);
    const expirou = vi.fn();
    c.onSessaoExpirada = expirou;
    await expect(c.historico()).rejects.toBeInstanceOf(ErroRequisicao);
    expect(expirou).toHaveBeenCalled();
  });

  it('propaga mensagem e campos de erro da API', async () => {
    const f = vi.fn().mockResolvedValue(json(400, { erro: 'validacao', mensagem: 'Senha fraca', campos: { senha: 'Senha fraca' } }));
    const c = new ClienteApi('http://api', f);
    const e = await c.cadastrar({ nome: 'a', email: 'a', senha: 'a', aceitePolitica: true }).catch((x) => x);
    expect(e).toMatchObject({ status: 400, codigo: 'validacao', message: 'Senha fraca', campos: { senha: 'Senha fraca' } });
  });

  it('falha de rede vira mensagem em linguagem simples (RNF008)', async () => {
    const c = new ClienteApi('http://api', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(c.conta()).rejects.toThrow(/Não foi possível falar com o servidor/);
  });

  it('erro 5xx não expõe detalhe técnico', async () => {
    const c = new ClienteApi('http://api', vi.fn().mockResolvedValue(new Response('stack trace', { status: 502 })));
    await expect(c.conta()).rejects.toThrow(/indisponível/);
  });
});

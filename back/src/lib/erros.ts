/** Erro de domínio com status HTTP e mensagem em linguagem simples (RNF007: erro diz o que fazer em seguida). */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly codigo: string,
    mensagem: string,
    public readonly campos?: Record<string, string>,
  ) {
    super(mensagem);
    this.name = 'AppError';
  }
}

export const naoEncontrado = (o = 'Recurso') => new AppError(404, 'nao_encontrado', `${o} não encontrado.`);
export const naoAutorizado = (m = 'Sua sessão expirou. Entre novamente.') => new AppError(401, 'nao_autorizado', m);
export const requisicaoInvalida = (m: string, campos?: Record<string, string>) =>
  new AppError(400, 'requisicao_invalida', m, campos);
export const conflito = (codigo: string, m: string) => new AppError(409, codigo, m);

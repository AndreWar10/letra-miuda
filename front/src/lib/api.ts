import type {
  CadastroInput,
  ConfirmarTipoInput,
  Documento,
  ErroApi,
  HistoricoItem,
  LeituraDetalhe,
  LoginInput,
  SessaoResposta,
  Usuario,
} from '@lm/contracts';

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3333';

export class ErroRequisicao extends Error {
  constructor(
    public readonly status: number,
    public readonly codigo: string,
    mensagem: string,
    public readonly campos?: Record<string, string>,
  ) {
    super(mensagem);
    this.name = 'ErroRequisicao';
  }
}

/**
 * Cliente HTTP da API. O access token vive só em memória; o refresh fica em cookie httpOnly
 * (o JavaScript da página nunca o lê). Em 401, tenta renovar uma vez e repete a chamada.
 */
export class ClienteApi {
  private accessToken: string | null = null;
  private renovando: Promise<SessaoResposta | null> | null = null;
  onSessaoExpirada?: () => void;

  constructor(
    private readonly base = API_URL,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  definirToken(token: string | null) {
    this.accessToken = token;
  }

  private async bruto(caminho: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('x-canal', 'web');
    if (this.accessToken) headers.set('authorization', `Bearer ${this.accessToken}`);
    if (init.body && !(init.body instanceof FormData) && !headers.has('content-type')) headers.set('content-type', 'application/json');
    try {
      return await this.fetchFn(`${this.base}${caminho}`, { ...init, headers, credentials: 'include' });
    } catch {
      throw new ErroRequisicao(0, 'sem_conexao', 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.');
    }
  }

  async renovar(): Promise<SessaoResposta | null> {
    this.renovando ??= (async () => {
      const r = await this.bruto('/auth/refresh', { method: 'POST', body: '{}' });
      if (!r.ok) {
        this.accessToken = null;
        return null;
      }
      const s = (await r.json()) as SessaoResposta;
      this.accessToken = s.accessToken;
      return s;
    })().finally(() => {
      this.renovando = null;
    });
    return this.renovando;
  }

  async req<T>(caminho: string, init: RequestInit = {}, tentarRenovar = true): Promise<T> {
    let r = await this.bruto(caminho, init);
    if (r.status === 401 && tentarRenovar && !caminho.startsWith('/auth/')) {
      const s = await this.renovar();
      if (s) r = await this.bruto(caminho, init);
      else this.onSessaoExpirada?.();
    }
    if (!r.ok) {
      let corpo: Partial<ErroApi> = {};
      try {
        corpo = (await r.json()) as ErroApi;
      } catch {
        /* sem corpo */
      }
      if (r.status >= 500 || r.status === 0) {
        throw new ErroRequisicao(r.status, corpo.erro ?? 'indisponivel', corpo.mensagem ?? 'O serviço está indisponível no momento. Tente de novo em instantes.');
      }
      throw new ErroRequisicao(r.status, corpo.erro ?? 'erro', corpo.mensagem ?? 'Não foi possível concluir.', corpo.campos);
    }
    if (r.status === 204) return undefined as T;
    const tipo = r.headers.get('content-type') ?? '';
    return (tipo.includes('application/json') ? r.json() : r.blob()) as Promise<T>;
  }

  /* ----- auth ----- */
  entrar = (d: LoginInput) => this.req<SessaoResposta>('/auth/login', { method: 'POST', body: JSON.stringify(d) });
  cadastrar = (d: CadastroInput) => this.req<SessaoResposta>('/auth/cadastro', { method: 'POST', body: JSON.stringify(d) });
  sair = () => this.req<void>('/auth/logout', { method: 'POST', body: '{}' });
  esqueciSenha = (email: string) => this.req<void>('/auth/esqueci-senha', { method: 'POST', body: JSON.stringify({ email }) });
  redefinirSenha = (token: string, senha: string) =>
    this.req<void>('/auth/redefinir-senha', { method: 'POST', body: JSON.stringify({ token, senha }) });

  /* ----- conta ----- */
  conta = () => this.req<Usuario>('/conta');
  atualizarConta = (d: { nome?: string; email?: string }) => this.req<Usuario>('/conta', { method: 'PATCH', body: JSON.stringify(d) });
  excluirConta = (senha: string) => this.req<void>('/conta', { method: 'DELETE', body: JSON.stringify({ senha }) });
  consentimentos = () => this.req<{ tipo: string; versaoTexto: string; canal: string; aceitoEm: string }[]>('/conta/consentimentos');

  /* ----- documentos / leituras ----- */
  historico = (busca?: string) => this.req<HistoricoItem[]>(`/historico${busca ? `?busca=${encodeURIComponent(busca)}` : ''}`);
  documento = (id: string) => this.req<Documento>(`/documentos/${id}`);
  confirmarTipo = (id: string, body: ConfirmarTipoInput) =>
    this.req<Documento>(`/documentos/${id}/confirmar-tipo`, { method: 'POST', body: JSON.stringify(body) });
  excluirDocumento = (id: string) => this.req<void>(`/documentos/${id}`, { method: 'DELETE' });
  leitura = (id: string) => this.req<LeituraDetalhe>(`/leituras/${id}`);
  reconhecerAviso = (id: string, consentimentoSaude?: boolean) =>
    this.req<LeituraDetalhe>(`/leituras/${id}/aviso`, { method: 'POST', body: JSON.stringify({ consentimentoSaude }) });
  tentarNovamente = (id: string) => this.req<LeituraDetalhe>(`/leituras/${id}/tentar-novamente`, { method: 'POST', body: '{}' });
  pdfLeitura = (id: string) => this.req<Blob>(`/leituras/${id}/pdf`);
  imagemPagina = (id: string) => this.req<Blob>(`/paginas/${id}/imagem`);

  /** Envio com progresso (HU02). Usa XHR porque fetch não expõe progresso de upload. */
  enviarDocumento(arquivos: File[], aoProgredir: (pct: number) => void): Promise<Documento> {
    const enviar = () =>
      new Promise<{ status: number; corpo: unknown }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${this.base}/documentos`);
        xhr.withCredentials = true;
        xhr.setRequestHeader('x-canal', 'web');
        if (this.accessToken) xhr.setRequestHeader('authorization', `Bearer ${this.accessToken}`);
        xhr.upload.onprogress = (e) => e.lengthComputable && aoProgredir(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => {
          let corpo: unknown = null;
          try {
            corpo = JSON.parse(xhr.responseText);
          } catch {
            /* vazio */
          }
          resolve({ status: xhr.status, corpo });
        };
        xhr.onerror = () => reject(new ErroRequisicao(0, 'sem_conexao', 'A conexão caiu durante o envio. Tente de novo.'));
        const fd = new FormData();
        for (const a of arquivos) fd.append('arquivo', a, a.name);
        xhr.send(fd);
      });
    return (async () => {
      let r = await enviar();
      if (r.status === 401 && (await this.renovar())) r = await enviar();
      if (r.status >= 200 && r.status < 300) return r.corpo as Documento;
      const e = (r.corpo ?? {}) as Partial<ErroApi>;
      throw new ErroRequisicao(r.status, e.erro ?? 'erro', e.mensagem ?? 'Não foi possível enviar o arquivo.');
    })();
  }
}

export const api = new ClienteApi();

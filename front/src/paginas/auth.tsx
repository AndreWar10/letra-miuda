import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Alerta, Logo } from '../componentes/base';
import { api, ErroRequisicao } from '../lib/api';
import { useAuth } from '../lib/auth';

function Moldura({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Logo tamanho="lg" />
          <p className="mt-2 text-sm text-tinta-suave">Entenda o papel antes de assinar, pagar ou tomar.</p>
        </div>
        <div className="cartao p-6">
          <h1 className="mb-5 text-lg font-bold">{titulo}</h1>
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-tinta-suave">A mesma conta vale no site e no aplicativo.</p>
      </div>
    </div>
  );
}

const msg = (e: unknown) => (e instanceof ErroRequisicao ? e.message : 'Algo deu errado. Tente de novo.');

export function PaginaEntrar() {
  const { entrar, usuario } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  if (usuario) return <Navigate to="/" replace />;

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErro(null);
    setEnviando(true);
    try {
      await entrar({ email: String(f.get('email')), senha: String(f.get('senha')) });
      navigate((loc.state as { de?: string } | null)?.de ?? '/', { replace: true });
    } catch (err) {
      setErro(msg(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Moldura titulo="Entrar">
      <form onSubmit={enviar} className="space-y-4" noValidate>
        {erro && <Alerta>{erro}</Alerta>}
        <div>
          <label htmlFor="email" className="rotulo">E-mail</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="campo" placeholder="voce@email.com" />
        </div>
        <div>
          <label htmlFor="senha" className="rotulo">Senha</label>
          <input id="senha" name="senha" type="password" autoComplete="current-password" required className="campo" />
          <div className="mt-1.5 text-right">
            <Link to="/esqueci-senha" className="btn-link text-xs">Esqueci minha senha</Link>
          </div>
        </div>
        <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <p className="text-center text-sm">
          <Link to="/cadastro" className="btn-link">Criar conta</Link>
        </p>
      </form>
    </Moldura>
  );
}

export function PaginaCadastro() {
  const { cadastrar, usuario } = useAuth();
  const navigate = useNavigate();
  const [erro, setErro] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  if (usuario) return <Navigate to="/" replace />;

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErro(null);
    setCampos({});
    setEnviando(true);
    try {
      await cadastrar({
        nome: String(f.get('nome')),
        email: String(f.get('email')),
        senha: String(f.get('senha')),
        aceitePolitica: f.get('aceite') === 'on' ? true : (false as unknown as true),
      });
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ErroRequisicao && err.campos) setCampos(err.campos);
      setErro(msg(err));
    } finally {
      setEnviando(false);
    }
  }

  const erroCampo = (c: string) => campos[c] && <p className="mt-1 text-xs text-risco">{campos[c]}</p>;

  return (
    <Moldura titulo="Criar conta">
      <form onSubmit={enviar} className="space-y-4" noValidate>
        {erro && <Alerta>{erro}</Alerta>}
        <div>
          <label htmlFor="nome" className="rotulo">Nome</label>
          <input id="nome" name="nome" autoComplete="name" required className="campo" />
          {erroCampo('nome')}
        </div>
        <div>
          <label htmlFor="email" className="rotulo">E-mail</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="campo" />
          {erroCampo('email')}
        </div>
        <div>
          <label htmlFor="senha" className="rotulo">Senha</label>
          <input id="senha" name="senha" type="password" autoComplete="new-password" required className="campo" aria-describedby="dica-senha" />
          <p id="dica-senha" className="mt-1 text-xs text-tinta-suave">Pelo menos 8 caracteres, com letras e números.</p>
          {erroCampo('senha')}
        </div>
        <div className="rounded-xl bg-papel p-3 text-xs leading-relaxed text-tinta-suave">
          <p className="mb-2">
            <strong className="text-tinta">Seus dados:</strong> os documentos são usados só para gerar a sua leitura e ficam no seu histórico até
            você excluir. Não usamos seus documentos para treinar modelos.
          </p>
          <p>
            <strong className="text-tinta">Limite:</strong> a leitura é um apoio para entender o documento e não substitui advogado, médico,
            farmacêutico ou contador.
          </p>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="aceite" className="mt-0.5 h-4 w-4 accent-tinta" />
          <span>Li e aceito a política de privacidade e o aviso de limite profissional.</span>
        </label>
        {erroCampo('aceitePolitica')}
        <button className="btn-primario w-full" disabled={enviando}>{enviando ? 'Criando…' : 'Criar conta'}</button>
        <p className="text-center text-sm">
          Já tem conta? <Link to="/entrar" className="btn-link">Entrar</Link>
        </p>
      </form>
    </Moldura>
  );
}

export function PaginaEsqueciSenha() {
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await api.esqueciSenha(String(new FormData(e.currentTarget).get('email')));
      setEnviado(true);
    } catch (err) {
      setErro(msg(err));
    }
  }
  return (
    <Moldura titulo="Recuperar senha">
      {enviado ? (
        <Alerta tipo="ok">Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. O link vale por 1 hora.</Alerta>
      ) : (
        <form onSubmit={enviar} className="space-y-4">
          {erro && <Alerta>{erro}</Alerta>}
          <div>
            <label htmlFor="email" className="rotulo">E-mail da conta</label>
            <input id="email" name="email" type="email" required className="campo" />
          </div>
          <button className="btn-primario w-full">Enviar link</button>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        <Link to="/entrar" className="btn-link">Voltar para entrar</Link>
      </p>
    </Moldura>
  );
}

export function PaginaRedefinirSenha() {
  const [params] = useSearchParams();
  const [ok, setOk] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(null);
    try {
      await api.redefinirSenha(params.get('token') ?? '', String(new FormData(e.currentTarget).get('senha')));
      setOk(true);
    } catch (err) {
      setErro(msg(err));
    }
  }
  return (
    <Moldura titulo="Nova senha">
      {ok ? (
        <Alerta tipo="ok">Senha alterada. Por segurança, encerramos as sessões abertas. <Link to="/entrar" className="btn-link">Entrar</Link></Alerta>
      ) : (
        <form onSubmit={enviar} className="space-y-4">
          {erro && <Alerta>{erro}</Alerta>}
          <div>
            <label htmlFor="senha" className="rotulo">Nova senha</label>
            <input id="senha" name="senha" type="password" autoComplete="new-password" required className="campo" />
            <p className="mt-1 text-xs text-tinta-suave">Pelo menos 8 caracteres, com letras e números.</p>
          </div>
          <button className="btn-primario w-full">Salvar nova senha</button>
        </form>
      )}
    </Moldura>
  );
}

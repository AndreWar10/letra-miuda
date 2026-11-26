import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CadastroInput, LoginInput, SessaoResposta, Usuario } from '@lm/contracts';
import { api } from './api';

interface EstadoAuth {
  usuario: Usuario | null;
  carregando: boolean;
  entrar(d: LoginInput): Promise<void>;
  cadastrar(d: CadastroInput): Promise<void>;
  sair(): Promise<void>;
  atualizarUsuario(u: Usuario): void;
  limpar(): void;
}

const Ctx = createContext<EstadoAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  const aplicar = useCallback((s: SessaoResposta) => {
    api.definirToken(s.accessToken);
    setUsuario(s.usuario);
  }, []);

  const limpar = useCallback(() => {
    api.definirToken(null);
    setUsuario(null);
  }, []);

  useEffect(() => {
    api.onSessaoExpirada = limpar;
    // Restaura a sessão a partir do cookie httpOnly de refresh.
    api
      .renovar()
      .then((s) => s && aplicar(s))
      .catch(() => undefined)
      .finally(() => setCarregando(false));
  }, [aplicar, limpar]);

  const valor = useMemo<EstadoAuth>(
    () => ({
      usuario,
      carregando,
      entrar: async (d) => aplicar(await api.entrar(d)),
      cadastrar: async (d) => aplicar(await api.cadastrar(d)),
      sair: async () => {
        await api.sair().catch(() => undefined);
        limpar();
      },
      atualizarUsuario: setUsuario,
      limpar,
    }),
    [usuario, carregando, aplicar, limpar],
  );

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAuth(): EstadoAuth {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}

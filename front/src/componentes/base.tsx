import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';

export function Logo({ tamanho = 'md' }: { tamanho?: 'md' | 'lg' }) {
  return (
    <span className={`font-serif tracking-tight text-tinta ${tamanho === 'lg' ? 'text-4xl' : 'text-2xl'}`}>
      Letra <span className="marca-texto">Miúda</span>
    </span>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-16 text-tinta-suave">
      <span className="h-9 w-9 animate-spin rounded-full border-4 border-papel-escuro border-t-tinta" />
      <span className="text-sm">{texto}</span>
    </div>
  );
}

export function Alerta({ tipo = 'erro', children }: { tipo?: 'erro' | 'aviso' | 'info' | 'ok'; children: ReactNode }) {
  const estilos = {
    erro: 'border-risco/30 bg-risco-suave text-risco',
    aviso: 'border-marca bg-marca-suave text-tinta',
    info: 'border-importa/20 bg-importa-suave text-tinta',
    ok: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  }[tipo];
  return (
    <div role={tipo === 'erro' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${estilos}`}>
      {children}
    </div>
  );
}

/** Diálogo modal acessível (foco inicial, Esc fecha, foco preso no conteúdo). */
export function Modal({ aberto, aoFechar, titulo, children }: { aberto: boolean; aoFechar(): void; titulo: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!aberto && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [aberto]);
  if (!aberto) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-titulo"
      onCancel={(e) => {
        e.preventDefault();
        aoFechar();
      }}
      className="m-auto w-[min(92vw,440px)] rounded-2xl p-0 shadow-2xl backdrop:bg-tinta/50"
    >
      <div className="p-6">
        <h2 id="modal-titulo" className="mb-2 text-lg font-bold">
          {titulo}
        </h2>
        {children}
      </div>
    </dialog>
  );
}

export function RotaProtegida() {
  const { usuario, carregando } = useAuth();
  const loc = useLocation();
  if (carregando) return <Carregando />;
  if (!usuario) return <Navigate to="/entrar" replace state={{ de: loc.pathname }} />;
  return <Outlet />;
}

export function Layout() {
  const { usuario, sair } = useAuth();
  const navigate = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) =>
    `relative py-1 text-sm font-medium transition ${isActive ? 'text-tinta after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:bg-marca' : 'text-tinta-suave hover:text-tinta'}`;
  return (
    <div className="min-h-screen">
      <header className="border-b border-tinta/10 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
          <NavLink to="/" aria-label="Letra Miúda — início">
            <Logo />
          </NavLink>
          <nav aria-label="Principal" className="flex gap-6">
            <NavLink to="/" end className={link}>
              Nova leitura
            </NavLink>
            <NavLink to="/historico" className={link}>
              Histórico
            </NavLink>
            <NavLink to="/conta" className={link}>
              Conta
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-tinta-suave sm:inline">{usuario?.nome}</span>
            <button
              className="btn-link"
              onClick={async () => {
                await sair();
                navigate('/entrar');
              }}
            >
              Sair
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

export function SeloTipo({ tipo }: { tipo: string | null }) {
  const cores: Record<string, string> = {
    contrato: 'bg-importa-suave text-importa',
    bula: 'bg-emerald-50 text-emerald-700',
    conta_consumo: 'bg-amber-50 text-amber-800',
  };
  const nomes: Record<string, string> = { contrato: 'Contrato', bula: 'Bula', conta_consumo: 'Conta de consumo', holerite: 'Holerite', edital: 'Edital' };
  if (!tipo) return <span className="rounded-md bg-ignorar-suave px-2 py-0.5 text-xs font-semibold text-ignorar">—</span>;
  return <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${cores[tipo] ?? 'bg-ignorar-suave text-ignorar'}`}>{nomes[tipo] ?? tipo}</span>;
}

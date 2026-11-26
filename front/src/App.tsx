import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';
import { Layout, RotaProtegida } from './componentes/base';
import { ErroRequisicao } from './lib/api';
import { AuthProvider } from './lib/auth';
import { PaginaCadastro, PaginaEntrar, PaginaEsqueciSenha, PaginaRedefinirSenha } from './paginas/auth';
import { PaginaConta } from './paginas/conta';
import { PaginaDocumento } from './paginas/documento';
import { PaginaHistorico } from './paginas/historico';
import { PaginaLeitura } from './paginas/leitura';
import { PaginaNovaLeitura } from './paginas/nova-leitura';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (n, e) => !(e instanceof ErroRequisicao && e.status >= 400 && e.status < 500) && n < 2,
      refetchOnWindowFocus: true,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/entrar" element={<PaginaEntrar />} />
            <Route path="/cadastro" element={<PaginaCadastro />} />
            <Route path="/esqueci-senha" element={<PaginaEsqueciSenha />} />
            <Route path="/redefinir-senha" element={<PaginaRedefinirSenha />} />
            <Route element={<RotaProtegida />}>
              <Route element={<Layout />}>
                <Route index element={<PaginaNovaLeitura />} />
                <Route path="/documentos/:id" element={<PaginaDocumento />} />
                <Route path="/leituras/:id" element={<PaginaLeitura />} />
                <Route path="/historico" element={<PaginaHistorico />} />
                <Route path="/conta" element={<PaginaConta />} />
              </Route>
            </Route>
            <Route path="*" element={<div className="p-10 text-center">Página não encontrada.</div>} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

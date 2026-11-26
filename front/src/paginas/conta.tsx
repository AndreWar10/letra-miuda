import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alerta, Modal } from '../componentes/base';
import { api, ErroRequisicao } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatarDataHora } from '../lib/util';

const NOMES_CONSENT: Record<string, string> = {
  politica_privacidade: 'Política de privacidade',
  aviso_limite_profissional: 'Aviso de limite profissional',
  dado_saude: 'Tratamento de dado de saúde (bulas)',
};

/** UC001 — consultar, alterar e excluir a conta. */
export function PaginaConta() {
  const { usuario, atualizarUsuario, limpar } = useAuth();
  const navigate = useNavigate();
  const [ok, setOk] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [senha, setSenha] = useState('');
  const consent = useQuery({ queryKey: ['consentimentos'], queryFn: api.consentimentos });

  const salvar = useMutation({
    mutationFn: (d: { nome: string; email: string }) => api.atualizarConta(d),
    onSuccess: (u) => {
      atualizarUsuario(u);
      setOk(true);
    },
  });
  const apagar = useMutation({
    mutationFn: () => api.excluirConta(senha),
    onSuccess: () => {
      limpar();
      navigate('/entrar', { replace: true });
    },
  });

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setOk(false);
    const f = new FormData(e.currentTarget);
    salvar.mutate({ nome: String(f.get('nome')), email: String(f.get('email')) });
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold">Conta</h1>

      <form onSubmit={enviar} className="cartao space-y-4 p-6">
        <h2 className="font-bold">Seus dados</h2>
        {ok && <Alerta tipo="ok">Dados atualizados.</Alerta>}
        {salvar.isError && <Alerta>{(salvar.error as ErroRequisicao).message}</Alerta>}
        <div>
          <label htmlFor="nome" className="rotulo">Nome</label>
          <input id="nome" name="nome" defaultValue={usuario?.nome} className="campo" required />
        </div>
        <div>
          <label htmlFor="email" className="rotulo">E-mail</label>
          <input id="email" name="email" type="email" defaultValue={usuario?.email} className="campo" required />
        </div>
        <button className="btn-primario" disabled={salvar.isPending}>Salvar</button>
      </form>

      <section className="cartao p-6">
        <h2 className="font-bold">Consentimentos registrados</h2>
        <p className="mt-1 text-sm text-tinta-suave">O que você aceitou, quando e por qual canal.</p>
        <ul className="mt-4 divide-y divide-tinta/5 text-sm">
          {consent.data?.map((c, idx) => (
            <li key={idx} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{NOMES_CONSENT[c.tipo] ?? c.tipo} <span className="text-tinta-suave">(versão {c.versaoTexto})</span></span>
              <span className="text-tinta-suave">{formatarDataHora(c.aceitoEm)} · {c.canal === 'app' ? 'aplicativo' : 'site'}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="cartao border-risco/20 p-6">
        <h2 className="font-bold text-risco">Excluir conta</h2>
        <p className="mt-1 text-sm text-tinta-suave">
          Apaga todos os seus documentos, leituras e consentimentos, no site e no aplicativo. Não é possível recuperar.
        </p>
        <button className="btn-perigo-contorno mt-4" onClick={() => setExcluir(true)}>Excluir minha conta</button>
      </section>

      <Modal aberto={excluir} aoFechar={() => setExcluir(false)} titulo="Excluir a conta?">
        <p className="text-sm">Todos os documentos, leituras e consentimentos serão apagados nos dois canais, sem possibilidade de recuperação.</p>
        <label htmlFor="senha-exclusao" className="rotulo mt-4">Confirme com sua senha atual</label>
        <input id="senha-exclusao" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} className="campo" autoComplete="current-password" />
        {apagar.isError && <div className="mt-3"><Alerta>{(apagar.error as Error).message}</Alerta></div>}
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secundario" onClick={() => setExcluir(false)}>Cancelar</button>
          <button className="btn-perigo" disabled={!senha || apagar.isPending} onClick={() => apagar.mutate()}>Excluir definitivamente</button>
        </div>
      </Modal>
    </div>
  );
}

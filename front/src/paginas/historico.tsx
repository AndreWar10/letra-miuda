import { useDeferredValue, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HistoricoItem } from '@lm/contracts';
import { Alerta, Carregando, Modal, SeloTipo } from '../componentes/base';
import { api } from '../lib/api';
import { baixarBlob, formatarData, nomeArquivoPdf } from '../lib/util';

const STATUS: Record<HistoricoItem['status'], string> = {
  recebido: 'Recebido',
  extraindo: 'Lendo…',
  aguardando_confirmacao: 'Confirmar tipo',
  processando: 'Gerando…',
  concluido: 'Pronta',
  recusado: 'Recusado',
  falha: 'Falhou',
};

export const destinoItem = (i: HistoricoItem) => (i.leituraId ? `/leituras/${i.leituraId}` : `/documentos/${i.documentoId}`);

/** UC005 (Fig. 9) — só as leituras do titular, as mesmas do aplicativo. */
export function PaginaHistorico() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busca, setBusca] = useState('');
  const termo = useDeferredValue(busca.trim());
  const [alvo, setAlvo] = useState<HistoricoItem | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['historico', termo],
    queryFn: () => api.historico(termo || undefined),
    refetchInterval: (query) => (query.state.data?.some((i) => ['recebido', 'extraindo', 'processando'].includes(i.status)) ? 2500 : false),
  });
  const excluir = useMutation({
    mutationFn: (i: HistoricoItem) => api.excluirDocumento(i.documentoId),
    onSuccess: () => {
      setAlvo(null);
      void qc.invalidateQueries({ queryKey: ['historico'] });
    },
  });

  async function exportar(i: HistoricoItem) {
    setErro(null);
    try {
      baixarBlob(await api.pdfLeitura(i.leituraId!), nomeArquivoPdf(i.titulo));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Histórico</h1>
          <p className="mt-1 text-sm text-tinta-suave">As mesmas leituras aparecem no aplicativo. Só você tem acesso.</p>
        </div>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou tipo" aria-label="Buscar no histórico" className="campo w-full sm:w-72" />
      </div>
      {erro && <div className="mt-4"><Alerta>{erro}</Alerta></div>}

      <div className="cartao mt-6 overflow-x-auto">
        {q.isPending ? (
          <Carregando />
        ) : q.isError ? (
          <div className="p-4"><Alerta>{(q.error as Error).message}</Alerta></div>
        ) : q.data.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-tinta-suave">{termo ? 'Nada encontrado para essa busca.' : 'Você ainda não tem leituras.'}</p>
            {!termo && <Link to="/" className="btn-primario mt-4">Fazer uma nova leitura</Link>}
          </div>
        ) : (
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-tinta/10 text-left text-xs uppercase tracking-wide text-tinta-suave">
                <th className="px-4 py-3 font-semibold">Documento</th>
                <th className="px-4 py-3 font-semibold">Tipo</th>
                <th className="px-4 py-3 font-semibold">Canal</th>
                <th className="px-4 py-3 font-semibold">Data</th>
                <th className="px-4 py-3 font-semibold">Riscos</th>
                <th className="px-4 py-3 font-semibold"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((i) => (
                <tr key={i.documentoId} className="border-b border-tinta/5 last:border-0 hover:bg-papel/60">
                  <td className="px-4 py-3">
                    <button className="text-left font-semibold hover:underline" onClick={() => navigate(destinoItem(i))}>{i.titulo}</button>
                    {i.status !== 'concluido' && <span className="ml-2 rounded bg-papel-escuro px-1.5 py-0.5 text-xs text-tinta-suave">{STATUS[i.status]}</span>}
                    {i.avisoPendente && <span className="ml-2 rounded bg-marca-suave px-1.5 py-0.5 text-xs">aviso pendente</span>}
                  </td>
                  <td className="px-4 py-3"><SeloTipo tipo={i.tipo} /></td>
                  <td className="px-4 py-3">{i.canalOrigem === 'app' ? 'Aplicativo' : 'Site'}</td>
                  <td className="px-4 py-3">{formatarData(i.criadoEm)}</td>
                  <td className="px-4 py-3 font-semibold text-risco">{i.leituraId && i.status === 'concluido' ? i.totalRiscos : '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs">
                    <button className="btn-link text-xs" onClick={() => navigate(destinoItem(i))}>Abrir</button>
                    {i.leituraId && i.status === 'concluido' && !i.avisoPendente && (
                      <> · <button className="btn-link text-xs" onClick={() => exportar(i)}>Exportar</button></>
                    )}
                    {' · '}
                    <button className="text-xs font-semibold text-risco hover:underline" onClick={() => setAlvo(i)}>Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal aberto={!!alvo} aoFechar={() => setAlvo(null)} titulo="Excluir esta leitura?">
        <p className="text-sm">Vamos apagar <strong>o resumo, os trechos e o arquivo original</strong> de “{alvo?.titulo}”.</p>
        <p className="mt-1 text-xs text-tinta-suave">A exclusão vale para o site e para o aplicativo e não pode ser desfeita.</p>
        {excluir.isError && <div className="mt-3"><Alerta>{(excluir.error as Error).message}</Alerta></div>}
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secundario" onClick={() => setAlvo(null)}>Cancelar</button>
          <button className="btn-perigo" onClick={() => alvo && excluir.mutate(alvo)} disabled={excluir.isPending}>Excluir definitivamente</button>
        </div>
      </Modal>
    </div>
  );
}

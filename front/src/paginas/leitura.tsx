import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NOMES_TIPO, type ItemLeitura, type LeituraDetalhe } from '@lm/contracts';
import { Alerta, Carregando, Modal, SeloTipo } from '../componentes/base';
import { agruparPorCamada, ColunaCamada, PaginaComDestaque } from '../componentes/leitura';
import { api, ErroRequisicao } from '../lib/api';
import { baixarBlob, formatarData, nomeArquivoPdf } from '../lib/util';

export function PaginaLeitura() {
  const { id = '' } = useParams();
  const q = useQuery({
    queryKey: ['leitura', id],
    queryFn: () => api.leitura(id),
    refetchInterval: (query) => (query.state.data?.status === 'processando' ? 1500 : false),
  });
  if (q.isPending) return <Carregando />;
  if (q.isError) return <Alerta>{(q.error as Error).message}</Alerta>;
  const l = q.data;
  if (!l.aviso.reconhecidoEm) return <AvisoLimite leitura={l} />;
  if (l.status === 'processando') return <Carregando texto="Montando a leitura em três camadas…" />;
  if (l.status === 'falha') return <FalhaLeitura leitura={l} />;
  return <VisaoLeitura leitura={l} />;
}

/**
 * Passo 2 de 2 — aviso de limite profissional (RN001/HU09). A leitura já está sendo gerada em paralelo;
 * o resultado só aparece depois do reconhecimento. Bula pede também o consentimento de dado de saúde (LGPD art. 11).
 */
export function AvisoLimite({ leitura }: { leitura: LeituraDetalhe }) {
  const qc = useQueryClient();
  const [entendi, setEntendi] = useState(false);
  const [saude, setSaude] = useState(false);
  const m = useMutation({
    mutationFn: () => api.reconhecerAviso(leitura.id, leitura.aviso.exigeConsentimentoSaude ? saude : undefined),
    onSuccess: (l) => qc.setQueryData(['leitura', leitura.id], l),
  });
  const pode = entendi && (!leitura.aviso.exigeConsentimentoSaude || saude);
  return (
    <div className="mx-auto max-w-md">
      <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">Passo 2 de 2</p>
      <h1 className="mt-1 text-2xl font-bold">Antes de ler</h1>
      <div className="cartao mt-4 space-y-4 p-5">
        <p className="text-sm leading-relaxed">{leitura.aviso.texto}</p>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} className="mt-0.5 h-4 w-4 accent-tinta" />
          Entendi que é apoio à leitura, não aconselhamento profissional.
        </label>
        {leitura.aviso.exigeConsentimentoSaude && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={saude} onChange={(e) => setSaude(e.target.checked)} className="mt-0.5 h-4 w-4 accent-tinta" />
            Autorizo o tratamento deste dado de saúde apenas para gerar a minha leitura.
          </label>
        )}
        {m.isError && <Alerta>{(m.error as ErroRequisicao).message}</Alerta>}
        <button className="btn-primario w-full" disabled={!pode || m.isPending} onClick={() => m.mutate()}>
          Ver leitura
        </button>
      </div>
    </div>
  );
}

function FalhaLeitura({ leitura }: { leitura: LeituraDetalhe }) {
  const qc = useQueryClient();
  const m = useMutation({ mutationFn: () => api.tentarNovamente(leitura.id), onSuccess: (l) => qc.setQueryData(['leitura', leitura.id], l) });
  return (
    <div className="mx-auto max-w-md py-8 text-center">
      <h1 className="text-2xl font-bold">Não conseguimos montar a leitura</h1>
      <p className="mt-2 text-sm text-tinta-suave">
        O serviço de leitura não respondeu como esperado. Para não mostrar nada inventado, preferimos não exibir um resumo incompleto.
      </p>
      {m.isError && <div className="mt-4"><Alerta>{(m.error as Error).message}</Alerta></div>}
      <button className="btn-primario mt-6" onClick={() => m.mutate()} disabled={m.isPending}>Tentar de novo</button>
    </div>
  );
}

/** Fig. 8 — camadas e documento original lado a lado; selecionar um item destaca o trecho na página. */
export function VisaoLeitura({ leitura }: { leitura: LeituraDetalhe }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const itens = leitura.itens ?? [];
  const grupos = useMemo(() => agruparPorCamada(itens), [itens]);
  const primeiro = itens.find((i) => i.localizado && i.evidencias.length) ?? null;
  const [selecionado, setSelecionado] = useState<ItemLeitura | null>(primeiro);
  const [paginaManual, setPaginaManual] = useState<number | null>(null);
  const [excluir, setExcluir] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ev = selecionado?.evidencias[0] ?? null;
  const numeroPagina = paginaManual ?? ev?.paginaNumero ?? 1;
  const pagina = leitura.paginas.find((p) => p.numero === numeroPagina) ?? leitura.paginas[0];
  const destaque = ev && ev.paginaNumero === numeroPagina ? ev.bbox : null;

  const excluirM = useMutation({
    mutationFn: () => api.excluirDocumento(leitura.documentoId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['historico'] });
      navigate('/historico');
    },
  });

  async function exportar() {
    setExportando(true);
    setErro(null);
    try {
      baixarBlob(await api.pdfLeitura(leitura.id), nomeArquivoPdf(leitura.titulo));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setExportando(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <SeloTipo tipo={leitura.tipo} />
          <h1 className="mt-1.5 text-2xl font-bold sm:text-3xl">{leitura.titulo}</h1>
          <p className="text-sm text-tinta-suave">
            Enviada pelo {leitura.canalOrigem === 'app' ? 'aplicativo' : 'site'} em {formatarData(leitura.criadoEm)} · {leitura.totalPaginas} página(s)
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secundario" onClick={exportar} disabled={exportando}>{exportando ? 'Gerando…' : 'Exportar PDF'}</button>
          <button className="btn-perigo-contorno" onClick={() => setExcluir(true)}>Excluir</button>
        </div>
      </div>

      <div className="mt-4">
        <Alerta tipo="aviso">
          <strong>Apoio à leitura:</strong> não substitui orientação profissional. Tudo vem do próprio documento ({NOMES_TIPO[leitura.tipo].toLowerCase()}),
          com o trecho original para você conferir.
        </Alerta>
      </div>
      {erro && <div className="mt-3"><Alerta>{erro}</Alerta></div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,420px)]">
        <ColunaCamada camada="importa" itens={grupos.importa} selecionado={selecionado?.id ?? null} aoSelecionar={(i) => { setSelecionado(i); setPaginaManual(null); }} />
        <div className="space-y-8">
          <ColunaCamada camada="risco" itens={grupos.risco} selecionado={selecionado?.id ?? null} aoSelecionar={(i) => { setSelecionado(i); setPaginaManual(null); }} />
          <ColunaCamada camada="pode_ignorar" itens={grupos.pode_ignorar} selecionado={selecionado?.id ?? null} aoSelecionar={(i) => { setSelecionado(i); setPaginaManual(null); }} />
        </div>
        <aside className="cartao h-fit p-4 lg:sticky lg:top-4" aria-label="Documento original">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="font-bold">Documento original</span>
            <span className="flex items-center gap-2 text-tinta-suave">
              <button className="btn-link disabled:opacity-30" aria-label="Página anterior" disabled={numeroPagina <= 1} onClick={() => setPaginaManual(numeroPagina - 1)}>‹</button>
              Página {numeroPagina} de {leitura.paginas.length}
              <button className="btn-link disabled:opacity-30" aria-label="Próxima página" disabled={numeroPagina >= leitura.paginas.length} onClick={() => setPaginaManual(numeroPagina + 1)}>›</button>
            </span>
          </div>
          {ev && selecionado && (
            <blockquote className="mb-3 rounded-lg bg-papel p-3 font-serif text-[15px] leading-snug">
              “{ev.trecho}”
              <footer className="mt-1 font-sans text-xs text-tinta-suave">{[selecionado.referencia, `página ${ev.paginaNumero}`].filter(Boolean).join(' · ')}</footer>
            </blockquote>
          )}
          <PaginaComDestaque paginaId={pagina?.id ?? null} destaque={destaque} rotulo={`Página ${numeroPagina} do documento original`} />
          <p className="mt-3 text-xs text-tinta-suave">Confira sempre no papel. Em caso de dúvida, procure um profissional ou a Defensoria Pública.</p>
        </aside>
      </div>

      <Modal aberto={excluir} aoFechar={() => setExcluir(false)} titulo="Excluir esta leitura?">
        <p className="text-sm">Vamos apagar <strong>o resumo, os trechos e o arquivo original</strong> de “{leitura.titulo}”.</p>
        <p className="mt-1 text-xs text-tinta-suave">A exclusão vale para o site e para o aplicativo e não pode ser desfeita.</p>
        {excluirM.isError && <div className="mt-3"><Alerta>{(excluirM.error as Error).message}</Alerta></div>}
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secundario" onClick={() => setExcluir(false)}>Cancelar</button>
          <button className="btn-perigo" onClick={() => excluirM.mutate()} disabled={excluirM.isPending}>Excluir definitivamente</button>
        </div>
      </Modal>
    </div>
  );
}

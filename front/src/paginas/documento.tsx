import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DESCRICAO_TIPO, NOMES_TIPO, TIPOS_ATIVOS, type Documento, type TipoDocumental } from '@lm/contracts';
import { Alerta, Carregando } from '../componentes/base';
import { api, ErroRequisicao } from '../lib/api';

const EM_ANDAMENTO = ['recebido', 'extraindo'];

/** Processamento → confirmação do tipo (UC003) → recusa (RN004/RN006). */
export function PaginaDocumento() {
  const { id = '' } = useParams();
  const q = useQuery({
    queryKey: ['documento', id],
    queryFn: () => api.documento(id),
    refetchInterval: (query) => (query.state.data && EM_ANDAMENTO.includes(query.state.data.status) ? 1200 : false),
  });

  if (q.isPending) return <Carregando />;
  if (q.isError) return <Alerta>{(q.error as Error).message}</Alerta>;
  const doc = q.data;

  if (EM_ANDAMENTO.includes(doc.status)) return <Processando doc={doc} />;
  if (doc.leituraId && ['processando', 'concluido', 'falha'].includes(doc.status)) return <Navigate to={`/leituras/${doc.leituraId}`} replace />;
  if (doc.status === 'recusado') return <Recusa doc={doc} />;
  if (doc.status === 'falha') return <Alerta>Não foi possível processar este documento. <Link className="btn-link" to="/">Envie de novo</Link>.</Alerta>;
  return <ConfirmarTipo doc={doc} />;
}

function Processando({ doc }: { doc: Documento }) {
  const etapas = [
    { rotulo: 'Páginas recebidas', feito: true },
    { rotulo: 'Extraindo o texto', feito: false, atual: true },
    { rotulo: 'Identificando o tipo', feito: false },
  ];
  return (
    <div className="mx-auto max-w-md py-10 text-center">
      <Carregando texto="" />
      <h1 className="text-2xl font-bold">Lendo seu documento</h1>
      <p className="mt-1 text-sm text-tinta-suave">{doc.totalPaginas} página(s) · costuma levar até 30 segundos</p>
      <ol className="mt-6 space-y-2 text-left">
        {etapas.map((e) => (
          <li key={e.rotulo} className={`rounded-xl border bg-white px-4 py-3 text-sm ${e.atual ? 'border-tinta font-semibold' : 'border-tinta/10'} ${!e.feito && !e.atual ? 'text-tinta-suave' : ''}`}>
            {e.feito ? '✅' : e.atual ? '⏳' : '○'} {e.rotulo}
          </li>
        ))}
      </ol>
      <p className="mt-6 text-xs text-tinta-suave">Pode sair desta tela: a leitura continua e aparece no histórico do site e do app.</p>
    </div>
  );
}

function SeletorTipo({ inicial, aoConfirmar, enviando }: { inicial: TipoDocumental | null; aoConfirmar(t: TipoDocumental | 'nenhum'): void; enviando: boolean }) {
  const [escolha, setEscolha] = useState<TipoDocumental | null>(inicial && TIPOS_ATIVOS.includes(inicial) ? inicial : null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (escolha) aoConfirmar(escolha);
      }}
    >
      <fieldset className="space-y-2.5">
        <legend className="sr-only">Tipo do documento</legend>
        {TIPOS_ATIVOS.map((t) => (
          <label
            key={t}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3 transition ${escolha === t ? 'border-tinta ring-1 ring-tinta' : 'border-tinta/15 hover:border-tinta/40'}`}
          >
            <input type="radio" name="tipo" value={t} checked={escolha === t} onChange={() => setEscolha(t)} className="h-4 w-4 accent-tinta" />
            <span>
              <span className="block text-sm font-semibold">{NOMES_TIPO[t]}</span>
              {DESCRICAO_TIPO[t] && <span className="block text-xs text-tinta-suave">{DESCRICAO_TIPO[t]}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      <button type="button" className="btn-link mt-4" onClick={() => aoConfirmar('nenhum')} disabled={enviando}>
        Não é nenhum desses
      </button>
      <button className="btn-primario mt-6 w-full" disabled={!escolha || enviando}>
        {enviando ? 'Confirmando…' : 'Confirmar tipo'}
      </button>
    </form>
  );
}

function useConfirmar(doc: Documento) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: TipoDocumental | 'nenhum') => api.confirmarTipo(doc.id, t === 'nenhum' ? { nenhum: true } : { tipo: t }),
    onSuccess: (d) => {
      qc.setQueryData(['documento', doc.id], d);
      void qc.invalidateQueries({ queryKey: ['historico'] });
      if (d.leituraId) navigate(`/leituras/${d.leituraId}`);
    },
  });
}

function ConfirmarTipo({ doc }: { doc: Documento }) {
  const confirmar = useConfirmar(doc);
  const c = doc.classificacao;
  const tipo = c?.tipoSugerido ?? null;
  const confianca = c?.confianca ?? 'baixa';
  const selo = { alta: 'bg-emerald-50 text-emerald-700', media: 'bg-amber-50 text-amber-800', baixa: 'bg-risco-suave text-risco' }[confianca];
  return (
    <div className="mx-auto max-w-md">
      <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">Passo 1 de 2</p>
      {tipo && confianca !== 'baixa' ? (
        <h1 className="mt-1 text-2xl font-bold">
          Parece {tipo === 'conta_consumo' ? 'uma' : 'um'} <span className="marca-texto">{tipo === 'conta_consumo' ? 'conta de consumo' : NOMES_TIPO[tipo].toLowerCase()}</span>
        </h1>
      ) : (
        <h1 className="mt-1 text-2xl font-bold">Qual é o tipo deste documento?</h1>
      )}
      <span className={`mt-2 inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${selo}`}>Confiança {confianca === 'media' ? 'média' : confianca}</span>
      <p className="mt-3 text-sm text-tinta-suave">
        {confianca === 'baixa'
          ? 'Não tivemos certeza. Escolha o tipo na lista ou envie uma foto mais nítida.'
          : 'Confira. Se não for, escolha o tipo certo — a leitura muda de molde conforme o tipo.'}
      </p>
      {confirmar.isError && <div className="mt-4"><Alerta>{(confirmar.error as ErroRequisicao).message}</Alerta></div>}
      <div className="mt-5">
        <SeletorTipo inicial={confianca === 'baixa' ? null : tipo} aoConfirmar={(t) => confirmar.mutate(t)} enviando={confirmar.isPending} />
      </div>
      {confianca === 'baixa' && (
        <p className="mt-4 text-center text-sm">
          <Link to="/" className="btn-link">Enviar outra foto ou arquivo</Link>
        </p>
      )}
    </div>
  );
}

function Recusa({ doc }: { doc: Documento }) {
  const [manual, setManual] = useState(false);
  const confirmar = useConfirmar(doc);
  const c = doc.classificacao;
  const podeEscolher = c?.motivoRecusa === 'tipo_nao_suportado';
  const reenvio = c?.motivoRecusa === 'sem_texto' || c?.motivoRecusa === 'ilegivel';
  if (manual) {
    return (
      <div className="mx-auto max-w-md">
        <h1 className="text-2xl font-bold">Escolha o tipo</h1>
        <p className="mt-1 text-sm text-tinta-suave">A leitura vai usar o molde do tipo escolhido.</p>
        {confirmar.isError && <div className="mt-4"><Alerta>{(confirmar.error as ErroRequisicao).message}</Alerta></div>}
        <div className="mt-5">
          <SeletorTipo inicial={null} aoConfirmar={(t) => confirmar.mutate(t)} enviando={confirmar.isPending} />
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md py-6 text-center">
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-papel-escuro text-3xl" aria-hidden>
        📄
      </div>
      <h1 className="text-2xl font-bold">{reenvio ? 'Não conseguimos ler este documento' : 'Ainda não leio este tipo de documento'}</h1>
      <p className="mt-2 text-sm text-tinta-suave">
        {c?.tipoSugerido && !TIPOS_ATIVOS.includes(c.tipoSugerido) && <>Parece {c.tipoSugerido === 'edital' ? 'um edital' : 'um holerite'}. </>}
        {c?.mensagemRecusa ?? 'Nesta versão o Letra Miúda lê apenas:'}
      </p>
      {!reenvio && (
        <ul className="mt-4 space-y-2 text-left">
          {TIPOS_ATIVOS.map((t) => (
            <li key={t} className="rounded-xl border border-tinta/10 bg-white px-4 py-3 text-sm">
              <strong>{NOMES_TIPO[t]}</strong>
              {DESCRICAO_TIPO[t] && <span className="text-tinta-suave"> — {DESCRICAO_TIPO[t]}</span>}
            </li>
          ))}
        </ul>
      )}
      <Link to="/" className="btn-primario mt-6 w-full">Enviar outro documento</Link>
      {podeEscolher && (
        <button className="btn-link mt-4" onClick={() => setManual(true)}>
          É um desses tipos? Escolher manualmente
        </button>
      )}
    </div>
  );
}

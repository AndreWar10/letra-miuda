import { useEffect, useState } from 'react';
import { CAMADAS, NOMES_CAMADA, type BBox, type Camada, type ItemLeitura } from '@lm/contracts';
import { api } from '../lib/api';

export const ESTILO_CAMADA: Record<Camada, { borda: string; texto: string; fundo: string; ponto: string }> = {
  importa: { borda: 'border-l-importa', texto: 'text-importa', fundo: 'bg-importa-suave', ponto: 'bg-importa' },
  risco: { borda: 'border-l-risco', texto: 'text-risco', fundo: 'bg-risco-suave', ponto: 'bg-risco' },
  pode_ignorar: { borda: 'border-l-ignorar', texto: 'text-ignorar', fundo: 'bg-ignorar-suave', ponto: 'bg-ignorar' },
};

/** Cartão de um item. Itens sem trecho aparecem como "não localizado" — nunca como afirmação (RN002). */
export function CartaoItem({ item, selecionado, aoSelecionar }: { item: ItemLeitura; selecionado: boolean; aoSelecionar(): void }) {
  const e = ESTILO_CAMADA[item.camada];
  if (!item.localizado) {
    return (
      <div className="rounded-xl border border-dashed border-tinta/15 bg-ignorar-suave/60 px-4 py-3" data-testid="item-nao-localizado">
        <p className="text-sm font-semibold text-tinta-suave">{item.titulo}</p>
        <p className="text-xs text-ignorar">Não localizado no documento.</p>
      </div>
    );
  }
  const ev = item.evidencias[0];
  return (
    <button
      type="button"
      onClick={aoSelecionar}
      aria-pressed={selecionado}
      className={`w-full rounded-xl border border-l-4 bg-white px-4 py-3 text-left shadow-sm transition hover:shadow ${e.borda} ${selecionado ? 'border-marca ring-2 ring-marca' : 'border-tinta/10'}`}
    >
      <p className="text-sm font-semibold leading-snug">{item.titulo}</p>
      {item.texto && <p className="mt-1 text-sm text-tinta-suave">{item.texto}</p>}
      {ev && (
        <p className={`mt-2 text-xs font-semibold ${e.texto === 'text-ignorar' ? 'text-tinta-suave' : 'text-importa'}`}>
          Ver trecho · {[item.referencia, `p. ${ev.paginaNumero}`].filter(Boolean).join(', ')} ›
        </p>
      )}
    </button>
  );
}

export function ColunaCamada({
  camada,
  itens,
  selecionado,
  aoSelecionar,
}: {
  camada: Camada;
  itens: ItemLeitura[];
  selecionado: string | null;
  aoSelecionar(i: ItemLeitura): void;
}) {
  const e = ESTILO_CAMADA[camada];
  return (
    <section aria-labelledby={`camada-${camada}`} className="space-y-2.5">
      <h2 id={`camada-${camada}`} className={`flex items-center gap-2 text-sm font-bold ${e.texto}`}>
        <span className={`h-2 w-2 rounded-full ${e.ponto}`} />
        {NOMES_CAMADA[camada]}
        <span className="font-medium text-tinta-suave">· {itens.filter((i) => i.localizado).length}</span>
      </h2>
      {itens.length === 0 && <p className="text-sm text-tinta-suave">Nada nesta camada.</p>}
      {itens.map((i) => (
        <CartaoItem key={i.id} item={i} selecionado={selecionado === i.id} aoSelecionar={() => aoSelecionar(i)} />
      ))}
    </section>
  );
}

export const agruparPorCamada = (itens: ItemLeitura[]) =>
  Object.fromEntries(CAMADAS.map((c) => [c, itens.filter((i) => i.camada === c)])) as Record<Camada, ItemLeitura[]>;

/** Carrega a imagem da página com o token (o <img> não envia Authorization). */
export function useImagemPagina(paginaId: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (!paginaId) return;
    let ativo = true;
    let criada: string | null = null;
    setUrl(null);
    setErro(false);
    api
      .imagemPagina(paginaId)
      .then((b) => {
        if (!ativo) return;
        criada = URL.createObjectURL(b);
        setUrl(criada);
      })
      .catch(() => ativo && setErro(true));
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
    };
  }, [paginaId]);
  return { url, erro };
}

/** Página original com o trecho-fonte destacado em amarelo (HU08). */
export function PaginaComDestaque({ paginaId, destaque, rotulo }: { paginaId: string | null; destaque: BBox | null; rotulo: string }) {
  const { url, erro } = useImagemPagina(paginaId);
  if (erro) return <p className="p-6 text-sm text-tinta-suave">Não foi possível carregar a página.</p>;
  if (!url) return <div className="aspect-[1/1.41] w-full animate-pulse rounded-lg bg-papel-escuro" aria-label="Carregando página" />;
  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-tinta/10 bg-white">
      <img src={url} alt={rotulo} className="block w-full" />
      {destaque && (
        <div
          data-testid="destaque"
          className="pointer-events-none absolute rounded-sm bg-marca/45 mix-blend-multiply ring-2 ring-marca transition-all"
          style={{
            left: `${(destaque.x - 0.005) * 100}%`,
            top: `${(destaque.y - 0.004) * 100}%`,
            width: `${(destaque.w + 0.01) * 100}%`,
            height: `${(destaque.h + 0.008) * 100}%`,
          }}
        />
      )}
    </div>
  );
}

import { CAMADAS, NAO_LOCALIZADO, RUBRICAS, type BBox, type Camada } from '../contracts/index.js';
import { CAMADA_DA_RUBRICA } from './ia/regras.js';
import type { SaidaLeitura, TipoAtivo } from './ia/tipos.js';
import { localizarTrecho, normalizar, truncar, unirBBox, valoresSustentados, type LinhaComPagina } from './texto.js';

export interface EvidenciaValidada {
  paginaNumero: number;
  trecho: string;
  bbox: BBox | null;
}

export interface ItemValidado {
  camada: Camada;
  rubrica: string;
  titulo: string;
  texto: string | null;
  referencia: string | null;
  localizado: boolean;
  ordem: number;
  evidencias: EvidenciaValidada[];
}

export interface LeituraValidada {
  titulo: string;
  itens: ItemValidado[];
  descartados: number;
}

/** Imperativos clínicos que o sistema não pode emitir por conta própria (RN001). */
const IMPERATIVOS_CLINICOS = /\b(pare|parar|interrompa|suspenda|aumente|diminua|reduza|dobre|tome|deixe de tomar|nao tome)\b/;

/**
 * Se o texto contém uma ordem clínica que não está na própria bula, substitui pela citação literal.
 * Mantém a transposição fiel do que a bula já afirma.
 */
export function sanitizarClinico(texto: string, trechos: string[]): string {
  const t = normalizar(texto);
  const m = t.match(IMPERATIVOS_CLINICOS);
  if (!m) return texto;
  const fonte = normalizar(trechos.join(' '));
  if (fonte.includes(m[0])) return texto;
  return `A bula diz: “${truncar(trechos.join(' '), 500)}”`;
}

const rotulo = (tipo: TipoAtivo, rubrica: string) => (RUBRICAS[tipo] as Record<string, string>)[rubrica] ?? rubrica;

function naoLocalizado(tipo: TipoAtivo, rubrica: string): Omit<ItemValidado, 'ordem'> {
  const camadaPadrao = CAMADA_DA_RUBRICA[tipo][rubrica];
  return {
    camada: camadaPadrao === 'pode_ignorar' || !camadaPadrao ? 'importa' : camadaPadrao,
    rubrica,
    titulo: rotulo(tipo, rubrica),
    texto: NAO_LOCALIZADO,
    referencia: null,
    localizado: false,
    evidencias: [],
  };
}

/**
 * Aplica as regras de negócio sobre a saída do modelo:
 *  - RN002: item de "importa"/"risco" sem trecho verificável não é afirmado (vira "não localizado");
 *  - RN002: valores (R$, %, datas, kWh) citados precisam estar nos trechos-fonte;
 *  - RN001: sem imperativos clínicos na bula;
 *  - HU05/HU07: rubrica obrigatória ausente aparece como "não localizado no documento".
 */
export function validarLeitura(tipo: TipoAtivo, saida: SaidaLeitura, linhas: LinhaComPagina[]): LeituraValidada {
  const itens: Omit<ItemValidado, 'ordem'>[] = [];
  let descartados = 0;

  for (const bruto of saida.itens) {
    if (!bruto.localizado) {
      itens.push(naoLocalizado(tipo, bruto.rubrica));
      continue;
    }

    const evidencias: EvidenciaValidada[] = [];
    for (const ev of bruto.evidencias) {
      const loc = localizarTrecho(ev.trecho, ev.linha, linhas);
      if (!loc) continue;
      evidencias.push({
        paginaNumero: loc.pagina,
        trecho: ev.trecho.trim(),
        bbox: unirBBox(loc.linhas.map((l) => l.bbox)),
      });
    }

    const exigeEvidencia = bruto.camada !== 'pode_ignorar';
    const trechos = evidencias.map((e) => e.trecho);
    const textoCompleto = `${bruto.titulo} ${bruto.texto ?? ''}`;
    const sustentado = evidencias.length > 0 && valoresSustentados(textoCompleto, trechos);

    if (exigeEvidencia && !sustentado) {
      descartados++;
      itens.push(naoLocalizado(tipo, bruto.rubrica));
      continue;
    }
    if (!exigeEvidencia && evidencias.length === 0 && bruto.evidencias.length > 0) {
      descartados++;
      continue;
    }

    let texto = bruto.texto;
    let titulo = bruto.titulo;
    if (tipo === 'bula') {
      texto = texto ? sanitizarClinico(texto, trechos) : texto;
      if (IMPERATIVOS_CLINICOS.test(normalizar(titulo)) && !IMPERATIVOS_CLINICOS.test(normalizar(trechos.join(' ')))) {
        titulo = rotulo(tipo, bruto.rubrica);
      }
    }

    itens.push({
      camada: bruto.camada,
      rubrica: bruto.rubrica,
      titulo: truncar(titulo, 160),
      texto,
      referencia: bruto.referencia,
      localizado: true,
      evidencias,
    });
  }

  // Uma rubrica localizada torna redundante o "não localizado" da mesma rubrica.
  const localizadas = new Set(itens.filter((i) => i.localizado).map((i) => i.rubrica));
  const filtrados = itens.filter((i, idx) => {
    if (i.localizado) return true;
    if (localizadas.has(i.rubrica)) return false;
    return itens.findIndex((o) => !o.localizado && o.rubrica === i.rubrica) === idx;
  });

  for (const rubrica of Object.keys(RUBRICAS[tipo])) {
    if (!filtrados.some((i) => i.rubrica === rubrica)) filtrados.push(naoLocalizado(tipo, rubrica));
  }

  const ordemRubrica = Object.keys(RUBRICAS[tipo]);
  const peso = (i: Omit<ItemValidado, 'ordem'>) => {
    const r = ordemRubrica.indexOf(i.rubrica);
    return CAMADAS.indexOf(i.camada) * 1000 + (i.localizado ? 0 : 500) + (r < 0 ? 400 : r);
  };
  const ordenados = filtrados.sort((a, b) => peso(a) - peso(b)).map((i, ordem) => ({ ...i, ordem }));

  return { titulo: truncar(saida.titulo || 'Documento', 160), itens: ordenados, descartados };
}

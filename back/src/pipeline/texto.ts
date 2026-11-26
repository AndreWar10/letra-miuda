import type { BBox } from '../contracts/index.js';
import type { LinhaExtraida } from '../db/schema.js';

/** Normaliza para comparação: sem acentos, minúsculas, aspas/traços unificados, espaços colapsados. */
export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[“”«»„"]/g, '"')
    .replace(/[‘’`´]/g, "'")
    .replace(/[–—−]/g, '-')
    .replace(/[ºª°]/g, 'o')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Distância de edição ≤ 1 (uma letra trocada, inserida ou removida) — ruído típico de OCR. */
function distanciaAte1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let difs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++difs > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return difs + (a.length - i) + (b.length - j) <= 1;
}

const tokens = (s: string) => normalizar(s).split(/[^a-z0-9$%,.]+/).filter((t) => t.length > 1);

/**
 * O trecho é sustentado pelo texto-fonte?
 * Aceita a citação literal (normalizada) ou, tolerando ruído de OCR, ≥ 90% dos tokens do trecho
 * presentes na janela em ordem.
 */
export function trechoSustentado(trecho: string, fonte: string): boolean {
  const t = normalizar(trecho);
  const f = normalizar(fonte);
  if (t.length < 4) return false;
  if (f.includes(t)) return true;
  const tt = tokens(trecho);
  if (tt.length < 3) return false;
  const tf = tokens(fonte);
  let j = 0;
  let achados = 0;
  for (const tok of tt) {
    const idx = tf.findIndex((x, k) => k >= j && (x === tok || (tok.length >= 5 && distanciaAte1(x, tok))));
    if (idx >= 0) {
      achados++;
      j = idx + 1;
    }
  }
  return achados / tt.length >= 0.9;
}

export interface LinhaComPagina extends LinhaExtraida {
  pagina: number;
}

export interface Localizacao {
  pagina: number;
  linhas: LinhaComPagina[];
}

/**
 * Localiza um trecho a partir da linha citada pelo modelo (janela de até 4 linhas).
 * Se a linha citada não sustentar o trecho, procura no documento inteiro — o modelo pode errar
 * o número da linha, mas nunca o conteúdo (RN002).
 */
export function localizarTrecho(trecho: string, linhaId: string | null, linhas: LinhaComPagina[]): Localizacao | null {
  const janela = (i: number): Localizacao | null => {
    for (let tam = 1; tam <= 4; tam++) {
      const sel = linhas.slice(i, i + tam);
      if (sel.length < tam) break;
      if (sel.some((l) => l.pagina !== sel[0]!.pagina)) break;
      if (trechoSustentado(trecho, sel.map((l) => l.texto).join(' '))) return { pagina: sel[0]!.pagina, linhas: sel };
    }
    return null;
  };
  if (linhaId) {
    const i = linhas.findIndex((l) => l.id === linhaId);
    if (i >= 0) {
      const r = janela(i) ?? (i > 0 ? janela(i - 1) : null);
      if (r) return r;
    }
  }
  for (let i = 0; i < linhas.length; i++) {
    const r = janela(i);
    if (r) return r;
  }
  return null;
}

export function unirBBox(caixas: (BBox | null)[]): BBox | null {
  const v = caixas.filter((b): b is BBox => b !== null);
  if (!v.length) return null;
  const x0 = Math.min(...v.map((b) => b.x));
  const y0 = Math.min(...v.map((b) => b.y));
  const x1 = Math.max(...v.map((b) => b.x + b.w));
  const y1 = Math.max(...v.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Valores numéricos relevantes (R$, %, kWh, datas) citados num texto. */
export function valoresCitados(texto: string): string[] {
  const re = /\d{1,3}(?:\.\d{3})*,\d{2}|\d+(?:,\d+)?\s?%|\d{1,2}\/\d{1,2}\/\d{2,4}|\d+(?:[.,]\d+)?\s?kwh/gi;
  return [...new Set((texto.match(re) ?? []).map((v) => normalizar(v).replace(/\s/g, '')))];
}

/** Todo valor citado no item precisa aparecer nos trechos-fonte (RN002: só valores do documento). */
export function valoresSustentados(texto: string, trechos: string[]): boolean {
  const fonte = normalizar(trechos.join(' ')).replace(/\s/g, '');
  return valoresCitados(texto).every((v) => fonte.includes(v));
}

export function truncar(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

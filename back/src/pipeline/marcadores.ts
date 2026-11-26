import type { Confianca, TipoDocumental } from '../contracts/index.js';
import { normalizar } from './texto.js';

/**
 * Marcadores textuais por tipo (UC003, passo 2). A confiança da classificação vem da
 * concordância entre o tipo sugerido pelo modelo e estes marcadores.
 */
export const MARCADORES: Record<TipoDocumental, RegExp[]> = {
  contrato: [
    /\blocador\b/,
    /\blocatario\b/,
    /\bcontratante\b/,
    /\bcontratad[ao]\b/,
    /\bclausula\b/,
    /\bcontrato de\b/,
    /\bforo\b/,
    /\bfiador\b/,
    /\brescisao\b/,
    /\bvigencia\b/,
  ],
  bula: [
    /\bposologia\b/,
    /\bcontraindicac/,
    /\bcomprimidos?\b/,
    /\bmedicamento\b/,
    /\breacoes adversas\b/,
    /\bmg\b/,
    /\bfarmaceutic/,
    /\bpara que este medicamento e indicado\b/,
    /\bsuperdose\b/,
    /\binteracoes medicamentosas\b/,
  ],
  conta_consumo: [
    /\bkwh\b/,
    /\bm3\b|\bm³/,
    /\bvencimento\b/,
    /\btotal a pagar\b/,
    /\bicms\b/,
    /\bpis\b|\bcofins\b/,
    /\bfatura\b/,
    /\bleitura (atual|anterior)\b/,
    /\bdistribuidora\b/,
    /\bconsumo\b/,
  ],
  holerite: [
    /\bholerite\b/,
    /\bproventos\b/,
    /\bdescontos\b/,
    /\bsalario base\b/,
    /\binss\b/,
    /\bfgts\b/,
    /\bliquido a receber\b/,
    /\bdemonstrativo de pagamento\b/,
  ],
  edital: [
    /\bedital\b/,
    /\binscricoes?\b/,
    /\bcandidatos?\b/,
    /\bprocesso seletivo\b/,
    /\bconcurso publico\b/,
    /\btaxa de inscricao\b/,
    /\bisencao\b/,
    /\bcronograma\b/,
  ],
};

export function contarMarcadores(texto: string): Record<TipoDocumental, number> {
  const t = normalizar(texto);
  const r = {} as Record<TipoDocumental, number>;
  for (const [tipo, res] of Object.entries(MARCADORES) as [TipoDocumental, RegExp[]][]) {
    r[tipo] = res.filter((re) => re.test(t)).length;
  }
  return r;
}

export function melhorPorMarcadores(texto: string): { tipo: TipoDocumental | null; contagem: number } {
  const c = contarMarcadores(texto);
  let melhor: TipoDocumental | null = null;
  let max = 0;
  for (const [tipo, n] of Object.entries(c) as [TipoDocumental, number][]) {
    if (n > max) {
      max = n;
      melhor = tipo;
    }
  }
  return { tipo: max >= 2 ? melhor : null, contagem: max };
}

/**
 * Confiança: alta se modelo e marcadores concordam com ≥ 3 marcadores;
 * média se concordam com menos evidência ou se o tipo do modelo tem ≥ 2 marcadores;
 * baixa nos demais casos.
 */
export function calcularConfianca(tipoModelo: TipoDocumental | null, texto: string): Confianca {
  if (!tipoModelo) return 'baixa';
  const c = contarMarcadores(texto);
  const { tipo: melhor } = melhorPorMarcadores(texto);
  const doModelo = c[tipoModelo];
  if (melhor === tipoModelo && doModelo >= 3) return 'alta';
  if (melhor === tipoModelo || doModelo >= 2) return 'media';
  return 'baixa';
}

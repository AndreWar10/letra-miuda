import type { BBox } from '../contracts/index.js';
import type { Config } from '../config.js';
import type { LinhaExtraida } from '../db/schema.js';
import { normalizar } from './texto.js';

export interface PaginaExtraida {
  numero: number;
  /** Imagem da página (PNG) para o destaque visual nos dois clientes. */
  imagem: Buffer;
  largura: number;
  altura: number;
  linhas: LinhaExtraida[];
  texto: string;
  /** 0..1 — confiança média do OCR (1 para texto nativo de PDF). */
  qualidade: number;
}

export interface ArquivoEnviado {
  dados: Buffer;
  mime: 'application/pdf' | 'image/jpeg' | 'image/png';
}

/** Extrai texto com posição e renderiza páginas. Interface para trocar OCR/renderer sem tocar no pipeline. */
export interface Extrator {
  contarPaginasPdf(dados: Buffer): Promise<number>;
  extrair(arquivos: ArquivoEnviado[]): Promise<PaginaExtraida[]>;
}

const ESCALA_RENDER = 1.6;
/** Abaixo disso, a página de PDF é tratada como digitalizada e vai para OCR. */
const MIN_CARACTERES_TEXTO_NATIVO = 40;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const bboxNorm = (x0: number, y0: number, x1: number, y1: number, w: number, h: number): BBox => ({
  x: clamp(x0 / w),
  y: clamp(y0 / h),
  w: clamp((x1 - x0) / w),
  h: clamp((y1 - y0) / h),
});

interface ItemTexto {
  str: string;
  x0: number;
  x1: number;
  topo: number;
  base: number;
}

/** Agrupa itens de texto do PDF em linhas visuais (mesma base, com tolerância). */
export function agruparEmLinhas(itens: ItemTexto[], numeroPagina: number, w: number, h: number): LinhaExtraida[] {
  const ordenados = itens.filter((i) => i.str.trim()).sort((a, b) => a.base - b.base || a.x0 - b.x0);
  const grupos: ItemTexto[][] = [];
  for (const it of ordenados) {
    const g = grupos.at(-1);
    const alturaRef = g ? Math.max(...g.map((x) => x.base - x.topo)) : 0;
    if (g && Math.abs(g[0]!.base - it.base) <= Math.max(2, alturaRef * 0.5)) g.push(it);
    else grupos.push([it]);
  }
  return grupos.map((g, idx) => {
    g.sort((a, b) => a.x0 - b.x0);
    let texto = '';
    let fimAnterior: number | null = null;
    for (const it of g) {
      if (fimAnterior !== null && it.x0 - fimAnterior > 1.5 && !texto.endsWith(' ')) texto += ' ';
      texto += it.str;
      fimAnterior = it.x1;
    }
    return {
      id: `p${numeroPagina}:l${idx + 1}`,
      texto: texto.replace(/\s+/g, ' ').trim(),
      bbox: bboxNorm(
        Math.min(...g.map((i) => i.x0)),
        Math.min(...g.map((i) => i.topo)),
        Math.max(...g.map((i) => i.x1)),
        Math.max(...g.map((i) => i.base)),
        w,
        h,
      ),
    };
  });
}

type Ocr = (imagem: Buffer, numeroPagina: number) => Promise<{ linhas: LinhaExtraida[]; qualidade: number; largura: number; altura: number }>;

export class ExtratorPadrao implements Extrator {
  private workerPromise: Promise<import('tesseract.js').Worker> | null = null;

  constructor(private readonly config: Pick<Config, 'OCR_LANG' | 'OCR_CACHE_DIR'>) {}

  private async pdfjs() {
    return import('pdfjs-dist/legacy/build/pdf.mjs');
  }

  async contarPaginasPdf(dados: Buffer): Promise<number> {
    const pdfjs = await this.pdfjs();
    const tarefa = pdfjs.getDocument({ data: new Uint8Array(dados), verbosity: 0 });
    try {
      return (await tarefa.promise).numPages;
    } finally {
      await tarefa.destroy();
    }
  }

  private ocr: Ocr = async (imagem, numeroPagina) => {
    if (!this.workerPromise) {
      const { createWorker } = await import('tesseract.js');
      this.workerPromise = createWorker(this.config.OCR_LANG, 1, { cachePath: this.config.OCR_CACHE_DIR });
    }
    const worker = await this.workerPromise;
    const sharp = (await import('sharp')).default;
    const meta = await sharp(imagem).metadata();
    const largura = meta.width ?? 1;
    const altura = meta.height ?? 1;
    const { data } = await worker.recognize(imagem, {}, { blocks: true, text: true });
    const linhasOcr = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
    const linhas = linhasOcr
      .map((l) => ({ texto: l.text.replace(/\s+/g, ' ').trim(), conf: l.confidence, b: l.bbox }))
      .filter((l) => l.texto.length > 0)
      .map((l, idx) => ({
        id: `p${numeroPagina}:l${idx + 1}`,
        texto: l.texto,
        bbox: bboxNorm(l.b.x0, l.b.y0, l.b.x1, l.b.y1, largura, altura),
        conf: l.conf,
      }));
    const totalChars = linhas.reduce((s, l) => s + l.texto.length, 0) || 1;
    const qualidade = linhas.reduce((s, l) => s + (l.conf / 100) * l.texto.length, 0) / totalChars;
    return { linhas: linhas.map(({ conf: _c, ...l }) => l), qualidade: Math.round(qualidade * 100) / 100, largura, altura };
  };

  async extrair(arquivos: ArquivoEnviado[]): Promise<PaginaExtraida[]> {
    const paginas: PaginaExtraida[] = [];
    for (const arq of arquivos) {
      if (arq.mime === 'application/pdf') paginas.push(...(await this.extrairPdf(arq.dados, paginas.length)));
      else paginas.push(await this.extrairImagem(arq.dados, paginas.length + 1));
    }
    return paginas;
  }

  private async extrairImagem(dados: Buffer, numero: number): Promise<PaginaExtraida> {
    const sharp = (await import('sharp')).default;
    // Corrige rotação EXIF, limita resolução e tira metadados (inclusive GPS) — LGPD.
    const imagem = await sharp(dados).rotate().resize({ width: 2000, height: 2800, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const r = await this.ocr(imagem, numero);
    return {
      numero,
      imagem,
      largura: r.largura,
      altura: r.altura,
      linhas: r.linhas,
      texto: r.linhas.map((l) => l.texto).join('\n'),
      qualidade: r.qualidade,
    };
  }

  private async extrairPdf(dados: Buffer, deslocamento: number): Promise<PaginaExtraida[]> {
    const pdfjs = await this.pdfjs();
    const { createCanvas } = await import('@napi-rs/canvas');
    const tarefa = pdfjs.getDocument({ data: new Uint8Array(dados), verbosity: 0 });
    const doc = await tarefa.promise;
    const out: PaginaExtraida[] = [];
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        const numero = deslocamento + p;
        const page = await doc.getPage(p);
        const viewport = page.getViewport({ scale: ESCALA_RENDER });
        const w = Math.ceil(viewport.width);
        const h = Math.ceil(viewport.height);
        const canvas = createCanvas(w, h);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport }).promise;
        const imagem = canvas.toBuffer('image/png');

        const conteudo = await page.getTextContent();
        const itens: ItemTexto[] = [];
        for (const raw of conteudo.items) {
          if (!('str' in raw)) continue;
          const [, , , d, e, f] = raw.transform as number[];
          const [x, yBase] = viewport.convertToViewportPoint(e!, f!) as [number, number];
          const altura = Math.abs(d!) * ESCALA_RENDER || 10;
          itens.push({ str: raw.str, x0: x, x1: x + raw.width * ESCALA_RENDER, base: yBase, topo: yBase - altura });
        }
        let linhas = agruparEmLinhas(itens, numero, w, h);
        let qualidade = 1;
        if (linhas.reduce((s, l) => s + l.texto.length, 0) < MIN_CARACTERES_TEXTO_NATIVO) {
          const r = await this.ocr(imagem, numero); // PDF digitalizado
          linhas = r.linhas;
          qualidade = r.qualidade;
        }
        out.push({ numero, imagem, largura: w, altura: h, linhas, texto: linhas.map((l) => l.texto).join('\n'), qualidade });
        page.cleanup();
      }
    } finally {
      await tarefa.destroy();
    }
    return out;
  }

  async encerrar() {
    if (this.workerPromise) await (await this.workerPromise).terminate();
  }
}

/** RN006: há texto documental suficiente e legível? Detecta também "página X de Y" com páginas faltando. */
export function avaliarQualidade(paginas: Pick<PaginaExtraida, 'texto' | 'qualidade'>[]):
  | { ok: true }
  | { ok: false; motivo: 'sem_texto' | 'ilegivel'; mensagem: string } {
  const total = paginas.reduce((s, p) => s + p.texto.replace(/\s/g, '').length, 0);
  if (total < 60) {
    return { ok: false, motivo: 'sem_texto', mensagem: 'Não encontramos texto de documento nas imagens. Envie uma foto do papel ou o PDF.' };
  }
  const qualidadeMedia = paginas.reduce((s, p) => s + p.qualidade, 0) / paginas.length;
  if (qualidadeMedia < 0.55) {
    return {
      ok: false,
      motivo: 'ilegivel',
      mensagem: 'A foto ficou difícil de ler (borrada, cortada ou com reflexo). Tente de novo com o papel plano, boa luz e as margens visíveis.',
    };
  }
  const texto = normalizar(paginas.map((p) => p.texto).join(' '));
  const declarado = Math.max(0, ...[...texto.matchAll(/pagina\s+\d+\s+de\s+(\d+)/g)].map((m) => Number(m[1])));
  if (declarado > paginas.length && declarado <= 30) {
    return {
      ok: false,
      motivo: 'ilegivel',
      mensagem: `O documento indica ${declarado} páginas, mas recebemos ${paginas.length}. Envie as páginas restantes para não gerar uma leitura incompleta.`,
    };
  }
  return { ok: true };
}

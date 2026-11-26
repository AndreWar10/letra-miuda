import { LIMITES_ENVIO } from '@lm/contracts';

export const formatarData = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const formatarDataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const formatarBytes = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

/**
 * Validação no cliente antes do envio (BPMN, 1º ponto de decisão / RN006).
 * O servidor valida de novo pelos bytes do arquivo.
 */
export function validarArquivos(arquivos: File[]): string | null {
  if (!arquivos.length) return 'Escolha um arquivo.';
  if (arquivos.length > LIMITES_ENVIO.maxPaginas) return `Envie no máximo ${LIMITES_ENVIO.maxPaginas} imagens.`;
  for (const a of arquivos) {
    if (!(LIMITES_ENVIO.mimeTypes as readonly string[]).includes(a.type)) {
      return `Não foi possível usar “${a.name}”: esse formato não é aceito. Salve como PDF, JPG ou PNG e envie de novo.`;
    }
  }
  const pdfs = arquivos.filter((a) => a.type === 'application/pdf');
  if (pdfs.length && arquivos.length > 1) return 'Envie um único PDF, ou então só imagens das páginas.';
  const total = arquivos.reduce((s, a) => s + a.size, 0);
  if (total > LIMITES_ENVIO.maxBytes) return `O envio tem ${formatarBytes(total)}; o limite é 20 MB.`;
  return null;
}

export function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const nomeArquivoPdf = (titulo: string) =>
  `leitura-${titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').toLowerCase().slice(0, 60)}.pdf`;

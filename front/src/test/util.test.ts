import { describe, expect, it } from 'vitest';
import { nomeArquivoPdf, validarArquivos } from '../lib/util';

const arquivo = (nome: string, tipo: string, tamanho = 1000) => {
  const f = new File(['x'], nome, { type: tipo });
  Object.defineProperty(f, 'size', { value: tamanho });
  return f;
};

describe('validarArquivos (validação antes do envio)', () => {
  it('aceita um PDF', () => expect(validarArquivos([arquivo('a.pdf', 'application/pdf')])).toBeNull());
  it('aceita várias imagens', () => expect(validarArquivos([arquivo('1.jpg', 'image/jpeg'), arquivo('2.png', 'image/png')])).toBeNull());
  it('recusa HEIC com a ação seguinte', () => {
    expect(validarArquivos([arquivo('contrato_foto.heic', 'image/heic')])).toMatch(/contrato_foto\.heic.*Salve como PDF, JPG ou PNG/);
  });
  it('recusa PDF junto com imagens', () => {
    expect(validarArquivos([arquivo('a.pdf', 'application/pdf'), arquivo('b.png', 'image/png')])).toMatch(/único PDF/);
  });
  it('recusa acima de 20 MB', () => expect(validarArquivos([arquivo('a.pdf', 'application/pdf', 21 * 1024 * 1024)])).toMatch(/20 MB/));
  it('recusa mais de 30 imagens', () => {
    expect(validarArquivos(Array.from({ length: 31 }, (_, i) => arquivo(`${i}.png`, 'image/png')))).toMatch(/30/);
  });
  it('recusa lista vazia', () => expect(validarArquivos([])).toBeTruthy());
});

describe('nomeArquivoPdf', () => {
  it('gera nome sem acentos', () => expect(nomeArquivoPdf('Conta de água — set/2026')).toBe('leitura-conta-de-agua-set-2026.pdf'));
});

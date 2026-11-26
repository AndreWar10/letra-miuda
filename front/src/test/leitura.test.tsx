import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeituraDetalhe } from '@lm/contracts';
import { api } from '../lib/api';
import { AvisoLimite, VisaoLeitura } from '../paginas/leitura';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

function leitura(over: Partial<LeituraDetalhe> = {}): LeituraDetalhe {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    documentoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    titulo: 'Contrato de locação residencial',
    tipo: 'contrato',
    canalOrigem: 'app',
    status: 'concluida',
    criadoEm: '2026-10-08T12:00:00Z',
    totalRiscos: 1,
    avisoPendente: false,
    totalPaginas: 2,
    paginas: [
      { id: P1, numero: 1, largura: 900, altura: 1270 },
      { id: P2, numero: 2, largura: 900, altura: 1270 },
    ],
    aviso: { texto: 'Não é parecer jurídico.', reconhecidoEm: '2026-10-08T12:01:00Z', exigeConsentimentoSaude: false },
    modeloIa: 'teste',
    itens: [
      {
        id: 'i1',
        camada: 'importa',
        rubrica: 'valor',
        titulo: 'Aluguel de R$ 1.800,00',
        texto: 'Pago até o dia 5.',
        localizado: true,
        referencia: 'Cláusula 3ª',
        evidencias: [{ id: 'e1', paginaId: P1, paginaNumero: 1, trecho: 'O valor do aluguel mensal é de R$ 1.800,00', bbox: { x: 0.1, y: 0.2, w: 0.7, h: 0.02 } }],
      },
      {
        id: 'i2',
        camada: 'risco',
        rubrica: 'multa',
        titulo: 'Multa se sair antes do prazo: 3 aluguéis',
        texto: null,
        localizado: true,
        referencia: 'Cláusula 9ª',
        evidencias: [{ id: 'e2', paginaId: P2, paginaNumero: 2, trecho: 'multa equivalente a 3 (três) aluguéis', bbox: { x: 0.1, y: 0.1, w: 0.7, h: 0.03 } }],
      },
      { id: 'i3', camada: 'risco', rubrica: 'foro', titulo: 'Prazo para devolver a caução', texto: 'Não localizado no documento.', localizado: false, referencia: null, evidencias: [] },
    ],
    ...over,
  } as LeituraDetalhe;
}

const renderizar = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'imagemPagina').mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:pagina');
  globalThis.URL.revokeObjectURL = vi.fn();
});

describe('VisaoLeitura (Fig. 8)', () => {
  it('separa as três camadas e mostra "não localizado" sem afirmar (RN002)', () => {
    renderizar(<VisaoLeitura leitura={leitura()} />);
    const importa = screen.getByRole('region', { name: /O que importa/ });
    const risco = screen.getByRole('region', { name: /O que é risco/ });
    expect(within(importa).getByText('Aluguel de R$ 1.800,00')).toBeInTheDocument();
    expect(within(risco).getByText(/Multa se sair antes/)).toBeInTheDocument();
    const nl = within(risco).getByTestId('item-nao-localizado');
    expect(nl).toHaveTextContent('Não localizado no documento.');
    expect(within(nl).queryByRole('button')).toBeNull();
  });

  it('cada item cita a cláusula e a página de origem (HU05)', () => {
    renderizar(<VisaoLeitura leitura={leitura()} />);
    expect(screen.getByText(/Ver trecho · Cláusula 9ª, p\. 2/)).toBeInTheDocument();
  });

  it('ao selecionar um item, mostra o trecho literal e muda para a página dele (HU08)', async () => {
    renderizar(<VisaoLeitura leitura={leitura()} />);
    expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Multa se sair antes/ }));
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument();
    expect(screen.getByText(/“multa equivalente a 3 \(três\) aluguéis”/)).toBeInTheDocument();
    expect(await screen.findByTestId('destaque')).toBeInTheDocument();
    expect(api.imagemPagina).toHaveBeenLastCalledWith(P2);
  });

  it('exclusão pede confirmação explicando que vale nos dois canais (HU12)', async () => {
    const excluir = vi.spyOn(api, 'excluirDocumento').mockResolvedValue(undefined);
    renderizar(<VisaoLeitura leitura={leitura()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(screen.getByText(/vale para o site e para o aplicativo/)).toBeInTheDocument();
    expect(excluir).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }));
    expect(excluir).toHaveBeenCalledWith('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  });
});

describe('AvisoLimite (RN001 / HU09)', () => {
  it('só libera a leitura após o reconhecimento', async () => {
    const reconhecer = vi.spyOn(api, 'reconhecerAviso').mockResolvedValue(leitura());
    renderizar(<AvisoLimite leitura={leitura({ aviso: { texto: 'Não é parecer jurídico.', reconhecidoEm: null, exigeConsentimentoSaude: false }, itens: null })} />);
    const ver = screen.getByRole('button', { name: 'Ver leitura' });
    expect(ver).toBeDisabled();
    await userEvent.click(screen.getByLabelText(/Entendi que é apoio à leitura/));
    expect(ver).toBeEnabled();
    await userEvent.click(ver);
    expect(reconhecer).toHaveBeenCalledWith(expect.any(String), undefined);
  });

  it('bula exige também o consentimento de dado de saúde', async () => {
    const reconhecer = vi.spyOn(api, 'reconhecerAviso').mockResolvedValue(leitura());
    renderizar(<AvisoLimite leitura={leitura({ tipo: 'bula', aviso: { texto: 'Não é orientação médica.', reconhecidoEm: null, exigeConsentimentoSaude: true }, itens: null })} />);
    await userEvent.click(screen.getByLabelText(/Entendi que é apoio à leitura/));
    expect(screen.getByRole('button', { name: 'Ver leitura' })).toBeDisabled();
    await userEvent.click(screen.getByLabelText(/dado de saúde/));
    await userEvent.click(screen.getByRole('button', { name: 'Ver leitura' }));
    expect(reconhecer).toHaveBeenCalledWith(expect.any(String), true);
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Documento } from '@lm/contracts';
import { api } from '../lib/api';
import { PaginaDocumento } from '../paginas/documento';

const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const doc = (over: Partial<Documento>): Documento => ({
  id: ID,
  canalOrigem: 'web',
  status: 'aguardando_confirmacao',
  totalPaginas: 3,
  criadoEm: '2026-10-08T12:00:00Z',
  classificacao: { tipoSugerido: 'contrato', confianca: 'alta', tipoConfirmado: null, motivoRecusa: null, mensagemRecusa: null },
  leituraId: null,
  ...over,
});

const renderizar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/documentos/${ID}`]}>
        <Routes>
          <Route path="/documentos/:id" element={<PaginaDocumento />} />
          <Route path="/leituras/:id" element={<p>tela da leitura</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => vi.restoreAllMocks());

describe('confirmação do tipo (UC003 / Fig. 5e)', () => {
  it('sugere o tipo com confiança e confirma', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(doc({}));
    const confirmar = vi.spyOn(api, 'confirmarTipo').mockResolvedValue(doc({ status: 'processando', leituraId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }));
    renderizar();
    expect(await screen.findByText('Confiança alta')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Contrato/ })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar tipo' }));
    expect(confirmar).toHaveBeenCalledWith(ID, { tipo: 'contrato' });
    expect(await screen.findByText('tela da leitura')).toBeInTheDocument();
  });

  it('permite corrigir o tipo', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(doc({}));
    const confirmar = vi.spyOn(api, 'confirmarTipo').mockResolvedValue(doc({ status: 'processando', leituraId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }));
    renderizar();
    await userEvent.click(await screen.findByRole('radio', { name: /Conta de consumo/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar tipo' }));
    expect(confirmar).toHaveBeenCalledWith(ID, { tipo: 'conta_consumo' });
  });

  it('confiança baixa pede escolha manual, sem tipo pré-marcado', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(doc({ classificacao: { tipoSugerido: 'bula', confianca: 'baixa', tipoConfirmado: null, motivoRecusa: null, mensagemRecusa: null } }));
    renderizar();
    expect(await screen.findByText('Qual é o tipo deste documento?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar tipo' })).toBeDisabled();
  });

  it('"Não é nenhum desses" envia a recusa', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(doc({}));
    const confirmar = vi.spyOn(api, 'confirmarTipo').mockResolvedValue(doc({ status: 'recusado' }));
    renderizar();
    await userEvent.click(await screen.findByRole('button', { name: 'Não é nenhum desses' }));
    expect(confirmar).toHaveBeenCalledWith(ID, { nenhum: true });
  });
});

describe('recusa (RN004 / Fig. 6i)', () => {
  it('explica, lista os tipos aceitos e oferece escolha manual', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(
      doc({
        status: 'recusado',
        classificacao: { tipoSugerido: 'holerite', confianca: 'alta', tipoConfirmado: null, motivoRecusa: 'tipo_nao_suportado', mensagemRecusa: 'Nesta versão o Letra Miúda lê apenas contratos, bulas de medicamento e contas de consumo.' },
      }),
    );
    renderizar();
    expect(await screen.findByText('Ainda não leio este tipo de documento')).toBeInTheDocument();
    expect(screen.getByText(/Parece um holerite/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enviar outro documento' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Escolher manualmente/ }));
    expect(screen.getByRole('radio', { name: /Contrato/ })).toBeInTheDocument();
  });

  it('foto ilegível pede nova captura e não oferece escolha manual (RN006)', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(
      doc({ status: 'recusado', classificacao: { tipoSugerido: null, confianca: 'baixa', tipoConfirmado: null, motivoRecusa: 'ilegivel', mensagemRecusa: 'A foto ficou difícil de ler.' } }),
    );
    renderizar();
    expect(await screen.findByText('Não conseguimos ler este documento')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Escolher manualmente/ })).toBeNull();
  });
});

describe('processamento (RNF006)', () => {
  it('mostra etapas e avisa que pode sair da tela', async () => {
    vi.spyOn(api, 'documento').mockResolvedValue(doc({ status: 'extraindo', classificacao: null }));
    renderizar();
    expect(await screen.findByText('Lendo seu documento')).toBeInTheDocument();
    expect(screen.getByText(/Pode sair desta tela/)).toBeInTheDocument();
  });
});

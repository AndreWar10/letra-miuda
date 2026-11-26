import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Alerta } from '../componentes/base';
import { api, ErroRequisicao } from '../lib/api';
import { formatarBytes, validarArquivos } from '../lib/util';

/** UC002 no web (Fig. 7): envio de arquivo, sem nenhum passo que exija câmera (RNF001). */
export function PaginaNovaLeitura() {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const [envio, setEnvio] = useState<{ nome: string; tamanho: number; pct: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(lista: FileList | File[] | null) {
    const arquivos = Array.from(lista ?? []);
    setErro(null);
    const invalido = validarArquivos(arquivos);
    if (invalido) {
      setErro(invalido);
      return;
    }
    const nome = arquivos.length > 1 ? `${arquivos.length} imagens` : arquivos[0]!.name;
    setEnvio({ nome, tamanho: arquivos.reduce((s, a) => s + a.size, 0), pct: 0 });
    try {
      const doc = await api.enviarDocumento(arquivos, (pct) => setEnvio((e) => (e ? { ...e, pct } : e)));
      navigate(`/documentos/${doc.id}`);
    } catch (e) {
      setEnvio(null);
      setErro(e instanceof ErroRequisicao ? e.message : 'Não foi possível enviar. Tente de novo.');
    }
  }

  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void enviar(e.dataTransfer.files);
  };

  return (
    <div>
      <h1 className="text-3xl font-bold">Nova leitura</h1>
      <p className="mt-1 text-tinta-suave">Envie o PDF ou a imagem do documento. Lemos contratos, bulas e contas de consumo.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={soltar}
          className={`flex min-h-[380px] flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-white p-8 text-center transition ${arrastando ? 'border-tinta bg-marca-suave' : 'border-tinta/20'}`}
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-papel-escuro text-2xl" aria-hidden>
            ⬆
          </div>
          <p className="text-lg font-bold">Arraste o arquivo aqui</p>
          <p className="my-2 text-sm text-tinta-suave">ou</p>
          <button className="btn-primario" onClick={() => input.current?.click()} disabled={!!envio}>
            Escolher arquivo
          </button>
          <input
            ref={input}
            type="file"
            className="sr-only"
            aria-label="Escolher arquivo"
            accept="application/pdf,image/jpeg,image/png"
            multiple
            onChange={(e) => {
              void enviar(e.target.files);
              e.target.value = '';
            }}
          />
          <p className="mt-4 text-xs text-tinta-suave">PDF, JPG ou PNG · até 20 MB · até 30 páginas</p>
        </div>

        <aside className="space-y-4">
          {envio && (
            <div className="cartao p-4" aria-live="polite">
              <p className="text-sm font-bold">Enviando</p>
              <div className="mt-2 flex justify-between text-sm">
                <span className="truncate font-medium">{envio.nome}</span>
                <span className="text-tinta-suave">{formatarBytes(envio.tamanho)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-papel-escuro" role="progressbar" aria-valuenow={envio.pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-tinta transition-all" style={{ width: `${envio.pct}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-tinta-suave">{envio.pct}% · conexão segura</p>
            </div>
          )}
          {erro && (
            <Alerta>
              <p className="font-semibold">Não foi possível usar o arquivo</p>
              <p className="mt-0.5">{erro}</p>
            </Alerta>
          )}
          <Alerta tipo="aviso">
            <strong>Seus dados:</strong> o arquivo é usado só para gerar a sua leitura e fica no seu histórico até você excluir. Não usamos seus
            documentos para treinar modelos.
          </Alerta>
        </aside>
      </div>
    </div>
  );
}

/**
 * Gera PDFs de exemplo (dados fictícios) em /exemplos e popula uma conta de demonstração
 * via API em execução (npm run dev). Uso: npm run db:seed-demo -w @lm/api
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarPdf, TEXTOS } from '../test/fixtures/documentos.js';

const API = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3333}`;
export const DEMO = { nome: 'Ana Demo', email: 'demo@letramiuda.test', senha: 'demo12345' };

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pasta = path.join(raiz, 'exemplos');
await mkdir(pasta, { recursive: true });

const arquivos = {
  'contrato-locacao.pdf': TEXTOS.contrato,
  'bula-losartana.pdf': TEXTOS.bula,
  'conta-energia.pdf': TEXTOS.conta_consumo,
  'holerite.pdf': TEXTOS.holerite,
} as const;
for (const [nome, paginas] of Object.entries(arquivos)) await writeFile(path.join(pasta, nome), await gerarPdf(paginas));
console.log(`PDFs de exemplo em ${pasta}`);

async function req(caminho: string, init: RequestInit & { token?: string; canal?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set('x-canal', init.canal ?? 'web');
  if (init.token) headers.set('authorization', `Bearer ${init.token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('content-type', 'application/json');
  const r = await fetch(`${API}${caminho}`, { ...init, headers });
  const corpo = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) throw new Error(`${caminho} → ${r.status} ${JSON.stringify(corpo)}`);
  return corpo;
}

let sessao = await req('/auth/login', { method: 'POST', body: JSON.stringify({ email: DEMO.email, senha: DEMO.senha }) }).catch(() => null);
if (!sessao) sessao = await req('/auth/cadastro', { method: 'POST', body: JSON.stringify({ ...DEMO, aceitePolitica: true }) });
const token: string = sessao.accessToken;

const historico = (await req('/historico', { token })) as unknown[];
if (historico.length) {
  console.log(`Conta demo já tem ${historico.length} documento(s). Nada a fazer.`);
  process.exit(0);
}

const enviar = async (nome: keyof typeof arquivos, canal: string) => {
  const fd = new FormData();
  const { readFile } = await import('node:fs/promises');
  fd.append('arquivo', new Blob([await readFile(path.join(pasta, nome))], { type: 'application/pdf' }), nome);
  const doc = await req('/documentos', { method: 'POST', body: fd, token, canal });
  for (let i = 0; i < 60; i++) {
    const d = await req(`/documentos/${doc.id}`, { token });
    if (!['recebido', 'extraindo'].includes(d.status)) return d;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('timeout aguardando extração');
};

for (const [nome, canal, tipo] of [
  ['contrato-locacao.pdf', 'app', 'contrato'],
  ['bula-losartana.pdf', 'web', 'bula'],
  ['conta-energia.pdf', 'web', 'conta_consumo'],
] as const) {
  const d = await enviar(nome, canal);
  const c = await req(`/documentos/${d.id}/confirmar-tipo`, { method: 'POST', body: JSON.stringify({ tipo }), token, canal });
  console.log(`${nome}: sugerido=${d.classificacao?.tipoSugerido} (${d.classificacao?.confianca}) → leitura ${c.leituraId}`);
}
const h = await enviar('holerite.pdf', 'app');
console.log(`holerite.pdf: ${h.status} (${h.classificacao?.motivoRecusa})`);
console.log(`\nConta demo pronta: ${DEMO.email} / ${DEMO.senha}`);

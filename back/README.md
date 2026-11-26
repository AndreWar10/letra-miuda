# Letra Miúda — back (API)

API REST em Node 24 + Fastify + TypeScript. Faz o pipeline de leitura assistida: recebe o documento,
extrai o texto com a posição de cada linha (texto nativo do PDF ou OCR), classifica o tipo, gera a leitura
em três camadas no esquema do tipo confirmado e **confere cada trecho-fonte contra o texto extraído** antes
de gravar.

## Rodando

```powershell
docker compose up -d                 # PostgreSQL 17 + SeaweedFS (S3) na porta 8333
npm install
copy .env.example .env               # troque o JWT_SECRET
npm run dev                          # http://localhost:3333 (migrations rodam no start)
npm run db:seed-demo                 # opcional: PDFs de exemplo em exemplos/ + conta demo
```

**Sem Docker:** no `.env`, use `DB_DRIVER=pglite`, `QUEUE_DRIVER=memoria` e `STORAGE_DRIVER=local`
(PostgreSQL embarcado em disco, arquivos em disco e fila em memória).

**IA:** sem `GEMINI_API_KEY`, a API usa o provedor heurístico local (determinístico, sem rede). Com a chave,
usa o Gemini com saída em esquema fixo. Por causa da LGPD, use o tier pago: no gratuito o Google pode usar os
dados para treino (RN007).

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API com recarga automática |
| `npm test` | testes de unidade e integração (Vitest + PGlite; não precisa de Docker) |
| `npm run typecheck` | checagem de tipos |
| `npm run db:generate` | gera migration a partir de `src/db/schema.ts` |
| `npm run db:migrate` | aplica as migrations |

## Organização

```
src/
├── contracts/     esquemas Zod e domínio (há uma cópia em front/src/contracts)
├── db/            esquema Drizzle (espelha o Apêndice A do TCC) e conexão
├── infra/         storage (local/S3), fila (memória/pg-boss), e-mail
├── modulos/       rotas: auth, conta, documentos, leituras
└── pipeline/      extração, marcadores, IA (Gemini/heurístico), validação, serviço
drizzle/           migrations SQL
test/              unidade e integração
```

## Endpoints

| Método | Rota | Uso |
|---|---|---|
| POST | `/auth/cadastro`, `/auth/login`, `/auth/refresh`, `/auth/logout` | sessão (JWT curto + refresh rotativo) |
| POST | `/auth/esqueci-senha`, `/auth/redefinir-senha` | recuperação de senha |
| GET/PATCH/DELETE | `/conta` | dados e exclusão da conta (exige senha) |
| GET | `/conta/consentimentos` | aceites versionados |
| POST | `/documentos` | envio (1 PDF ou até 30 imagens) → 202 |
| GET | `/documentos/:id` | status e classificação |
| POST | `/documentos/:id/confirmar-tipo` | `{tipo}` ou `{nenhum: true}` |
| DELETE | `/documentos/:id` | apaga documento, leitura, evidências e arquivos |
| GET | `/historico?busca=` | histórico do titular |
| GET | `/leituras/:id` | leitura (itens só depois do aviso) |
| POST | `/leituras/:id/aviso` | reconhece o aviso (bula: consentimento de saúde) |
| POST | `/leituras/:id/tentar-novamente` | nova tentativa após falha do modelo |
| GET | `/leituras/:id/pdf` | exportação em PDF |
| GET | `/paginas/:id/imagem` | imagem da página para o destaque |

O header `x-canal: web|app` registra o canal de origem. Recurso de outro usuário responde 404.

## Como as regras de negócio são garantidas

| Regra | Onde |
|---|---|
| RN001 aviso antes do resultado | `itens: null` até `POST /leituras/:id/aviso`; `validacao.ts → sanitizarClinico` tira ordens clínicas |
| RN002 fidelidade ao original | o modelo cita a linha (`p2:l14`); `texto.ts → localizarTrecho` confere o trecho e `valoresSustentados` confere R$, %, datas e kWh. Sem evidência válida, o item vira "não localizado" |
| RN003 tipo confirmado | a leitura só nasce em `confirmar-tipo`; confiança = modelo × marcadores (`marcadores.ts`) |
| RN004 fora do escopo | catálogo `tipo_documental.ativo`; holerite e edital são recusados |
| RN005 / RNF004 exclusão real | `ON DELETE CASCADE` + remoção no storage; expurgo por `RETENCAO_DIAS` |
| RN006 qualidade mínima | `extracao.ts → avaliarQualidade` (sem texto, OCR ruim, páginas faltando) |
| RNF003 sessão | argon2id, JWT de 15 min, refresh rotativo com detecção de reuso |
| Marco Civil art. 15 | `log_acesso` sem FK: sobrevive à exclusão da conta |

## Ajustes em relação ao modelo do TCC

Mantido o script do Apêndice A, com acréscimos: `pagina.linhas/largura/altura` (linhas do OCR com posição),
`leitura.titulo`, `item_leitura.referencia`, `token_recuperacao`, `log_acesso` e `status_leitura_enum`.
A leitura é disparada logo após a confirmação do tipo, em paralelo com o aviso, e só é exibida depois do
reconhecimento.

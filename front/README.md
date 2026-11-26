# Letra Miúda — front (web)

Aplicação web em React 19 + Vite + TypeScript. Cobre o fluxo do protótipo (Figs. 7–9): envio de arquivo com
progresso, confirmação do tipo, aviso de limite profissional, leitura em três camadas com o documento original
lado a lado e o trecho destacado, histórico com exportação em PDF e exclusão, e conta.

## Rodando

```powershell
npm install
copy .env.example .env      # VITE_API_URL=http://localhost:3333
npm run dev                 # http://localhost:5173
```

A API (`back/`) precisa estar rodando.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm test` | testes (Vitest + Testing Library) |
| `npm run typecheck` | checagem de tipos |
| `npm run build` | build de produção em `dist/` |

## Organização

```
src/
├── contracts/    esquemas Zod e domínio — CÓPIA de back/src/contracts
├── lib/          cliente HTTP (refresh automático), auth, utilitários
├── componentes/  layout, modal, cartões de item, página com destaque
├── paginas/      entrar/cadastro, nova leitura, documento, leitura, histórico, conta
└── test/         testes
```

## Segurança

- O access token fica só em memória; o refresh token vai num cookie `httpOnly` (o JavaScript não o lê).
- Em 401 o cliente renova a sessão uma vez e repete a chamada; se não der, volta para o login.
- Os arquivos são validados antes do envio (formato, tamanho, páginas) e de novo no servidor, pelos bytes.

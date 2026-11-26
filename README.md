# Letra Miúda

Leitura assistida de documentos opacos (contrato, bula de medicamento e conta de consumo) em três camadas:
**o que importa**, **o que é risco** e **o que pode ignorar na primeira leitura**. Cada afirmação aponta
para o trecho original, destacado na página do documento.

TCC — Fatec Franca "Dr. Thomaz Novelino", Desenvolvimento de Software Multiplataforma (2026).

**Grupo Letra Miúda:** André Guerra Santos ([@AndreWar10](https://github.com/AndreWar10)) e Vinícius Vicente Avila Lima ([@ViniciusAvila1](https://github.com/ViniciusAvila1)).

## Vídeo de demonstração

▶️ **https://www.youtube.com/watch?v=RTm2pLsO9dc**

## Documentos do PI

| Documento | Arquivo |
|---|---|
| Documento de especificação — entrega final (Word) | [`docs/PI_Letra_Miuda_Entrega_Final.docx`](docs/PI_Letra_Miuda_Entrega_Final.docx) |
| Documento de especificação — entrega final (PDF) | [`docs/PI_Letra_Miuda_Entrega_Final.pdf`](docs/PI_Letra_Miuda_Entrega_Final.pdf) |

## Estrutura

| Pasta | O que é | Stack |
|---|---|---|
| [`back/`](back) | API REST e pipeline de leitura (extração, classificação, IA, validação) | Node 24, Fastify, Zod, Drizzle, PostgreSQL, pg-boss, S3 |
| [`front/`](front) | Aplicação web (envio de arquivo, leitura lado a lado, histórico) | React 19, Vite, TanStack Query, Tailwind 4 |
| [`mobile/`](mobile) | Aplicativo (captura pela câmera, leitura em abas, histórico) | Flutter, Riverpod, go_router, Dio |

Os dois clientes consomem a mesma API e o mesmo banco: a mesma conta e o mesmo histórico valem no site e no
aplicativo (RN008).

## Rodando tudo localmente

1. **Back** — veja `back/README.md` (`docker compose up -d` + `npm run dev`, porta 3333).
2. **Front** — `cd front`, `npm install`, `npm run dev` (porta 5173).
3. **Mobile** — `cd mobile`, `flutter run --dart-define=API_URL=http://10.0.2.2:3333` (emulador Android).

## Contratos compartilhados

Os esquemas Zod e o vocabulário de domínio (tipos documentais, camadas, avisos, rubricas) existem em
`back/src/contracts` e numa cópia em `front/src/contracts`; o app espelha os valores em
`mobile/lib/core/dominio.dart`. **Ao mudar um esquema, altere nos três lugares.**

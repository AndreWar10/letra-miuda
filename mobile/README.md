# Letra Miúda — mobile (Flutter)

Aplicativo Android/iOS. Cobre o fluxo do protótipo (Figs. 4–6): entrada, início com leituras recentes, captura
de várias páginas (câmera ou galeria), processamento, confirmação do tipo, aviso de limite profissional,
leitura em abas de cor fixa, trecho-fonte com destaque na página e recusa de tipo fora do escopo.

## Rodando

```powershell
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:3333   # emulador Android
flutter run --dart-define=API_URL=http://localhost:3333  # simulador iOS
```

No celular físico, use o IP do computador na rede (ex.: `http://192.168.0.10:3333`). Sem `API_URL`, o app usa
`10.0.2.2` no Android e `localhost` nas demais plataformas. A API (`back/`) precisa estar rodando.

## Testes

```powershell
flutter analyze
flutter test
```

## Organização

```
lib/
├── core/     api.dart (Dio + refresh automático), modelos, domínio, tema
├── estado.dart  providers Riverpod (auth, histórico, seletor de imagens)
├── app.dart  rotas (go_router) e navegação inferior
└── telas/    auth, início, captura, documento (processamento/tipo/recusa), leitura, histórico, conta
```

## Segurança

- O refresh token fica no Keystore/Keychain (`flutter_secure_storage`); o access token, só em memória.
- As requisições enviam `x-canal: app`, para o histórico mostrar o canal de origem.

## Próximos passos

- Scanner com detecção de bordas em tempo real (ML Kit Document Scanner / VisionKit), como na Fig. 4c.

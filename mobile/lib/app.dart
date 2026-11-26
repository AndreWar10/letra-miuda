import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'core/tema.dart';
import 'estado.dart';
import 'telas/auth.dart';
import 'telas/captura.dart';
import 'telas/conta.dart';
import 'telas/documento.dart';
import 'telas/historico.dart';
import 'telas/inicio.dart';
import 'telas/leitura.dart';

final roteadorProvider = Provider<GoRouter>((ref) {
  final auth = AuthListenable(ref.read(authProvider));
  ref.listen(authProvider, (_, n) => auth.value = n);
  ref.onDispose(auth.dispose);

  return GoRouter(
    initialLocation: '/',
    refreshListenable: auth,
    redirect: (context, st) {
      final a = auth.value;
      if (a.carregando) return st.matchedLocation == '/carregando' ? null : '/carregando';
      final publica = ['/entrar', '/cadastro', '/esqueci-senha'].contains(st.matchedLocation);
      if (!a.autenticado) return publica ? null : '/entrar';
      if (publica || st.matchedLocation == '/carregando') return '/';
      return null;
    },
    routes: [
      GoRoute(
        path: '/carregando',
        builder: (_, _) => const Scaffold(body: Center(child: CircularProgressIndicator())),
      ),
      GoRoute(path: '/entrar', builder: (_, _) => const TelaEntrar()),
      GoRoute(path: '/cadastro', builder: (_, _) => const TelaCadastro()),
      GoRoute(path: '/esqueci-senha', builder: (_, _) => const TelaEsqueciSenha()),
      GoRoute(
        path: '/captura',
        builder: (_, st) => TelaCaptura(abrirCamera: st.uri.queryParameters['origem'] != 'galeria'),
      ),
      GoRoute(
        path: '/documentos/:id',
        builder: (_, st) => TelaDocumento(id: st.pathParameters['id']!),
      ),
      GoRoute(
        path: '/leituras/:id',
        builder: (_, st) => TelaLeitura(id: st.pathParameters['id']!),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, st, shell) => CascaNavegacao(shell: shell),
        branches: [
          StatefulShellBranch(
            routes: [GoRoute(path: '/', builder: (_, _) => const TelaInicio())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/historico', builder: (_, _) => const TelaHistorico())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: '/conta', builder: (_, _) => const TelaConta())],
          ),
        ],
      ),
    ],
  );
});

class CascaNavegacao extends StatelessWidget {
  const CascaNavegacao({super.key, required this.shell});
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: shell,
    bottomNavigationBar: NavigationBar(
      selectedIndex: shell.currentIndex,
      backgroundColor: Colors.white,
      indicatorColor: Cores.marcaSuave,
      onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
      destinations: const [
        NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Início'),
        NavigationDestination(icon: Icon(Icons.history), label: 'Histórico'),
        NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Conta'),
      ],
    ),
  );
}

class LetraMiudaApp extends ConsumerWidget {
  const LetraMiudaApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => MaterialApp.router(
    title: 'Letra Miúda',
    debugShowCheckedModeBanner: false,
    theme: temaLetraMiuda(),
    routerConfig: ref.watch(roteadorProvider),
    locale: const Locale('pt', 'BR'),
  );
}

Future<void> prepararLocale() => initializeDateFormatting('pt_BR');

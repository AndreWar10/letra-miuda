import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';
import 'inicio.dart';

/// UC005 — histórico único entre canais (RN008), com exclusão confirmada (HU12).
class TelaHistorico extends ConsumerWidget {
  const TelaHistorico({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hist = ref.watch(historicoProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Histórico', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(historicoProvider.future),
        child: hist.when(
          data: (l) => l.isEmpty
              ? ListView(
                  children: const [
                    Padding(
                      padding: EdgeInsets.all(32),
                      child: Text('Você ainda não tem leituras.', textAlign: TextAlign.center),
                    ),
                  ],
                )
              : ListView(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  children: [
                    const Text('As mesmas leituras aparecem no site. Só você tem acesso.', style: TextStyle(color: Cores.tintaSuave, fontSize: 13)),
                    const SizedBox(height: 8),
                    for (final i in l)
                      LinhaHistorico(
                        item: i,
                        trailing: IconButton(
                          tooltip: 'Excluir ${i.titulo}',
                          icon: const Icon(Icons.delete_outline, color: Cores.risco),
                          onPressed: () async {
                            if (!await confirmarExclusao(context, i.titulo)) return;
                            try {
                              await ref.read(apiProvider).excluirDocumento(i.documentoId);
                              ref.invalidate(historicoProvider);
                            } catch (e) {
                              if (context.mounted) mostrarErro(context, e);
                            }
                          },
                        ),
                      ),
                  ],
                ),
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ListView(
            padding: const EdgeInsets.all(16),
            children: [CaixaAviso(erro: true, child: Text(mensagemErro(e)))],
          ),
        ),
      ),
    );
  }
}

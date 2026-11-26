import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';

/// UC001 — conta: dados, sair e exclusão definitiva (exige a senha atual).
class TelaConta extends ConsumerWidget {
  const TelaConta({super.key});

  Future<void> _excluir(BuildContext context, WidgetRef ref) async {
    final senha = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Excluir a conta?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Todos os documentos, leituras e consentimentos serão apagados no site e no aplicativo, sem possibilidade de recuperação.'),
            const SizedBox(height: 12),
            TextField(
              controller: senha,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Senha atual'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancelar')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Cores.risco, minimumSize: const Size(0, 44)),
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Excluir definitivamente'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(apiProvider).excluirConta(senha.text);
      ref.read(authProvider.notifier).encerrarLocal();
    } catch (e) {
      if (context.mounted) mostrarErro(context, e);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final u = ref.watch(authProvider).usuario;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Conta', style: TextStyle(fontWeight: FontWeight.w800)),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              leading: const CircleAvatar(
                backgroundColor: Cores.marca,
                child: Icon(Icons.person, color: Cores.tinta),
              ),
              title: Text(u?.nome ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(u?.email ?? ''),
            ),
          ),
          const SizedBox(height: 12),
          const CaixaAviso(
            child: Text(
              'Seus documentos são usados só para gerar a leitura e ficam no histórico até você excluir. Não usamos seus documentos para treinar modelos.',
            ),
          ),
          const SizedBox(height: 24),
          OutlinedButton(onPressed: () => ref.read(authProvider.notifier).sair(), child: const Text('Sair')),
          const SizedBox(height: 12),
          TextButton(
            onPressed: () => _excluir(context, ref),
            style: TextButton.styleFrom(foregroundColor: Cores.risco),
            child: const Text('Excluir minha conta'),
          ),
        ],
      ),
    );
  }
}

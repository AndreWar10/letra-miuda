import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../core/modelos.dart';
import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';

String destinoHistorico(HistoricoItem i) => i.leituraId != null ? '/leituras/${i.leituraId}' : '/documentos/${i.documentoId}';

String resumoHistorico(HistoricoItem i) {
  final hoje = DateUtils.isSameDay(i.criadoEm.toLocal(), DateTime.now());
  final data = hoje ? 'Hoje' : DateFormat('dd/MM', 'pt_BR').format(i.criadoEm.toLocal());
  final canal = i.canalOrigem == 'app' ? 'app' : 'site';
  final extra = switch (i.status) {
    'concluido' => i.tipo == 'bula' ? '${i.totalRiscos} alertas' : '${i.totalRiscos} riscos',
    'recusado' => 'recusado',
    'aguardando_confirmacao' => 'confirmar tipo',
    'falha' => 'falhou',
    _ => 'processando…',
  };
  return '$data · $canal · $extra';
}

class LinhaHistorico extends StatelessWidget {
  const LinhaHistorico({super.key, required this.item, this.trailing});
  final HistoricoItem item;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    leading: SeloTipo(tipo: item.tipo),
    title: Text(item.titulo, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
    subtitle: Text(resumoHistorico(item), style: const TextStyle(fontSize: 12, color: Cores.tintaSuave)),
    trailing: trailing,
    onTap: () => context.push(destinoHistorico(item)),
  );
}

/// Fig. 4b — início: atalho para nova leitura e leituras recentes com canal de origem.
class TelaInicio extends ConsumerWidget {
  const TelaInicio({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final usuario = ref.watch(authProvider).usuario;
    final hist = ref.watch(historicoProvider);
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.refresh(historicoProvider.future),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text('Olá, ${usuario?.nome.split(' ').first ?? ''}', style: const TextStyle(color: Cores.tintaSuave)),
              const Text('O que você precisa\nentender hoje?', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, height: 1.15)),
              const SizedBox(height: 20),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(color: Cores.tinta, borderRadius: BorderRadius.circular(16)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Nova leitura',
                      style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16),
                    ),
                    const Text('Contrato, bula ou conta de consumo', style: TextStyle(color: Colors.white70, fontSize: 13)),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton(
                            style: FilledButton.styleFrom(backgroundColor: Cores.marca, foregroundColor: Cores.tinta, minimumSize: const Size(0, 46)),
                            onPressed: () => context.push('/captura'),
                            child: const Text('Fotografar'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(
                              foregroundColor: Colors.white,
                              side: const BorderSide(color: Colors.white70),
                              minimumSize: const Size(0, 46),
                            ),
                            onPressed: () => context.push('/captura?origem=galeria'),
                            child: const Text('Galeria'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
              const Text('Leituras recentes', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
              const SizedBox(height: 6),
              hist.when(
                data: (l) => l.isEmpty
                    ? const Padding(
                        padding: EdgeInsets.symmetric(vertical: 16),
                        child: Text('Você ainda não tem leituras.', style: TextStyle(color: Cores.tintaSuave)),
                      )
                    : Column(children: [for (final i in l.take(5)) LinhaHistorico(item: i)]),
                loading: () => const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: CircularProgressIndicator()),
                ),
                error: (e, _) => CaixaAviso(erro: true, child: Text(mensagemErro(e))),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

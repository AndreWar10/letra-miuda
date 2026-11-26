import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/dominio.dart';
import '../core/tema.dart';

/// Logo com o "Miúda" sublinhado pelo marca-texto.
class Logo extends StatelessWidget {
  const Logo({super.key, this.tamanho = 32});
  final double tamanho;

  @override
  Widget build(BuildContext context) {
    final estilo = TextStyle(fontFamily: 'serif', fontSize: tamanho, fontWeight: FontWeight.w700, color: Cores.tinta, height: 1.1);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text('Letra ', style: estilo),
        Stack(
          children: [
            Positioned(
              left: 0,
              right: 0,
              bottom: tamanho * .08,
              height: tamanho * .38,
              child: const ColoredBox(color: Cores.marca),
            ),
            Text('Miúda', style: estilo),
          ],
        ),
      ],
    );
  }
}

class CaixaAviso extends StatelessWidget {
  const CaixaAviso({super.key, required this.child, this.erro = false});
  final Widget child;
  final bool erro;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: erro ? const Color(0xFFFDF0EF) : Cores.marcaSuave,
      borderRadius: BorderRadius.circular(12),
      border: Border.all(color: erro ? Cores.risco.withValues(alpha: .3) : Cores.marca),
    ),
    child: DefaultTextStyle.merge(
      style: TextStyle(fontSize: 13, color: erro ? Cores.risco : Cores.tinta),
      child: child,
    ),
  );
}

class SeloTipo extends StatelessWidget {
  const SeloTipo({super.key, required this.tipo});
  final String? tipo;

  @override
  Widget build(BuildContext context) {
    final cor = Cores.doTipo(tipo);
    return Container(
      width: 44,
      height: 32,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: cor, borderRadius: BorderRadius.circular(6)),
      child: Text(
        siglaTipo[tipo] ?? '—',
        style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800),
      ),
    );
  }
}

String mensagemErro(Object e) => e is ErroApi ? e.mensagem : 'Algo deu errado. Tente de novo.';

void mostrarErro(BuildContext context, Object e) =>
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(mensagemErro(e)), backgroundColor: Cores.risco));

Future<bool> confirmarExclusao(BuildContext context, String titulo) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Excluir esta leitura?'),
        content: Text(
          'Vamos apagar o resumo, os trechos e o arquivo original de “$titulo”.\n\nA exclusão vale para o site e para o aplicativo e não pode ser desfeita.',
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
    ) ??
    false;

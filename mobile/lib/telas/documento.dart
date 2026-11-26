import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/dominio.dart';
import '../core/modelos.dart';
import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';

/// Acompanha o documento: processamento (Fig. 5d) → confirmação do tipo (5e) → recusa (6i).
class TelaDocumento extends ConsumerStatefulWidget {
  const TelaDocumento({super.key, required this.id, this.intervalo = const Duration(milliseconds: 1200)});
  final String id;
  final Duration intervalo;
  @override
  ConsumerState<TelaDocumento> createState() => _TelaDocumentoState();
}

class _TelaDocumentoState extends ConsumerState<TelaDocumento> {
  Documento? _doc;
  Object? _erro;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _carregar();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _carregar() async {
    try {
      final d = await ref.read(apiProvider).documento(widget.id);
      if (!mounted) return;
      setState(() => _doc = d);
      if (d.emAndamento) {
        _timer = Timer(widget.intervalo, _carregar);
      } else if (d.leituraId != null && ['processando', 'concluido', 'falha'].contains(d.status)) {
        context.pushReplacement('/leituras/${d.leituraId}');
      }
    } catch (e) {
      if (mounted) setState(() => _erro = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _doc;
    Widget corpo;
    if (_erro != null) {
      corpo = Padding(
        padding: const EdgeInsets.all(20),
        child: CaixaAviso(erro: true, child: Text(mensagemErro(_erro!))),
      );
    } else if (d == null || d.emAndamento || (d.leituraId != null && d.status != 'recusado')) {
      corpo = _Processando(paginas: d?.totalPaginas);
    } else if (d.status == 'recusado') {
      corpo = TelaRecusa(doc: d, aoAtualizar: (n) => setState(() => _doc = n));
    } else if (d.status == 'falha') {
      corpo = const Padding(
        padding: EdgeInsets.all(20),
        child: CaixaAviso(erro: true, child: Text('Não foi possível processar este documento. Envie de novo.')),
      );
    } else {
      corpo = ConfirmarTipo(doc: d);
    }
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(child: corpo),
    );
  }
}

class _Processando extends StatelessWidget {
  const _Processando({this.paginas});
  final int? paginas;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(24),
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const SizedBox(
          width: 56,
          height: 56,
          child: CircularProgressIndicator(strokeWidth: 5, color: Cores.tinta, backgroundColor: Cores.papelEscuro),
        ),
        const SizedBox(height: 24),
        const Text('Lendo seu documento', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
        Text('${paginas ?? '…'} página(s) · costuma levar até 30 segundos', style: const TextStyle(color: Cores.tintaSuave)),
        const SizedBox(height: 20),
        const _Etapa('✅ Páginas recebidas'),
        const _Etapa('⏳ Extraindo o texto', atual: true),
        const _Etapa('○ Identificando o tipo'),
        const SizedBox(height: 16),
        const Text(
          'Pode sair desta tela: a leitura continua e aparece no histórico do site e do app.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 12, color: Cores.tintaSuave),
        ),
      ],
    ),
  );
}

class _Etapa extends StatelessWidget {
  const _Etapa(this.texto, {this.atual = false});
  final String texto;
  final bool atual;
  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: const EdgeInsets.symmetric(vertical: 4),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(10),
      border: Border.all(color: atual ? Cores.tinta : Cores.tinta.withValues(alpha: .1)),
    ),
    child: Text(texto, style: TextStyle(fontWeight: atual ? FontWeight.w700 : FontWeight.w400)),
  );
}

/// Lista de tipos aceitos para escolha/correção (HU03).
class SeletorTipo extends StatelessWidget {
  const SeletorTipo({super.key, required this.escolha, required this.aoEscolher});
  final String? escolha;
  final ValueChanged<String> aoEscolher;

  @override
  Widget build(BuildContext context) => RadioGroup<String>(
    groupValue: escolha,
    onChanged: (v) => v == null ? null : aoEscolher(v),
    child: Column(
      children: [
        for (final t in tiposAtivos)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Material(
              color: Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: escolha == t ? Cores.tinta : Cores.tinta.withValues(alpha: .15), width: escolha == t ? 1.5 : 1),
              ),
              child: RadioListTile<String>(
                value: t,
                title: Text(nomesTipo[t]!, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                subtitle: Text(descricaoTipo[t]!, style: const TextStyle(fontSize: 12)),
              ),
            ),
          ),
      ],
    ),
  );
}

/// Fig. 5e — "Parece um contrato" + confiança; o usuário confirma, corrige ou diz que não é nenhum.
class ConfirmarTipo extends ConsumerStatefulWidget {
  const ConfirmarTipo({super.key, required this.doc});
  final Documento doc;
  @override
  ConsumerState<ConfirmarTipo> createState() => _ConfirmarTipoState();
}

class _ConfirmarTipoState extends ConsumerState<ConfirmarTipo> {
  late String? _escolha;
  bool _enviando = false;

  String get _confianca => widget.doc.classificacao?.confianca ?? 'baixa';

  @override
  void initState() {
    super.initState();
    final s = widget.doc.classificacao?.tipoSugerido;
    _escolha = _confianca != 'baixa' && tiposAtivos.contains(s) ? s : null;
  }

  Future<void> _confirmar(String? tipo) async {
    setState(() => _enviando = true);
    try {
      final d = await ref.read(apiProvider).confirmarTipo(widget.doc.id, tipo);
      ref.invalidate(historicoProvider);
      if (!mounted) return;
      if (d.leituraId != null) {
        context.pushReplacement('/leituras/${d.leituraId}');
      } else {
        context.pushReplacement('/documentos/${d.id}');
      }
    } catch (e) {
      if (mounted) mostrarErro(context, e);
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.doc.classificacao?.tipoSugerido;
    final conf = _confianca;
    final corSelo = switch (conf) {
      'alta' => const Color(0xFF047857),
      'media' => const Color(0xFFB45309),
      _ => Cores.risco,
    };
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'PASSO 1 DE 2',
          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Cores.tintaSuave, letterSpacing: .8),
        ),
        const SizedBox(height: 4),
        if (s != null && conf != 'baixa')
          Text.rich(
            TextSpan(
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
              children: [
                TextSpan(text: s == 'conta_consumo' ? 'Parece uma ' : 'Parece um '),
                TextSpan(
                  text: s == 'conta_consumo' ? 'conta de consumo' : nomesTipo[s]!.toLowerCase(),
                  style: const TextStyle(backgroundColor: Cores.marca),
                ),
              ],
            ),
          )
        else
          const Text('Qual é o tipo deste documento?', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(color: corSelo.withValues(alpha: .1), borderRadius: BorderRadius.circular(6)),
            child: Text(
              'Confiança ${conf == 'media' ? 'média' : conf}',
              style: TextStyle(color: corSelo, fontSize: 12, fontWeight: FontWeight.w700),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          conf == 'baixa'
              ? 'Não tivemos certeza. Escolha o tipo na lista ou envie uma foto mais nítida.'
              : 'Confira. Se não for, escolha o tipo certo — a leitura muda de molde conforme o tipo.',
          style: const TextStyle(color: Cores.tintaSuave),
        ),
        const SizedBox(height: 16),
        SeletorTipo(escolha: _escolha, aoEscolher: (t) => setState(() => _escolha = t)),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(onPressed: _enviando ? null : () => _confirmar(null), child: const Text('Não é nenhum desses')),
        ),
        const SizedBox(height: 16),
        FilledButton(onPressed: _escolha == null || _enviando ? null : () => _confirmar(_escolha), child: Text(_enviando ? 'Confirmando…' : 'Confirmar tipo')),
      ],
    );
  }
}

/// Fig. 6i — recusa clara com a lista de tipos aceitos (RN004) ou pedido de nova captura (RN006).
class TelaRecusa extends ConsumerStatefulWidget {
  const TelaRecusa({super.key, required this.doc, this.aoAtualizar});
  final Documento doc;
  final ValueChanged<Documento>? aoAtualizar;
  @override
  ConsumerState<TelaRecusa> createState() => _TelaRecusaState();
}

class _TelaRecusaState extends ConsumerState<TelaRecusa> {
  bool _manual = false;
  String? _escolha;

  @override
  Widget build(BuildContext context) {
    final c = widget.doc.classificacao;
    final reenvio = c?.motivoRecusa == 'sem_texto' || c?.motivoRecusa == 'ilegivel';
    final podeEscolher = c?.motivoRecusa == 'tipo_nao_suportado';
    if (_manual) {
      return ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Text('Escolha o tipo', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
          const SizedBox(height: 16),
          SeletorTipo(escolha: _escolha, aoEscolher: (t) => setState(() => _escolha = t)),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: _escolha == null
                ? null
                : () async {
                    try {
                      final d = await ref.read(apiProvider).confirmarTipo(widget.doc.id, _escolha);
                      if (context.mounted && d.leituraId != null) context.pushReplacement('/leituras/${d.leituraId}');
                    } catch (e) {
                      if (context.mounted) mostrarErro(context, e);
                    }
                  },
            child: const Text('Confirmar tipo'),
          ),
        ],
      );
    }
    final sugerido = c?.tipoSugerido;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const SizedBox(height: 16),
        Center(
          child: Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(color: Cores.papelEscuro, borderRadius: BorderRadius.circular(16)),
            child: const Icon(Icons.description_outlined, size: 32, color: Cores.tintaSuave),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          reenvio ? 'Não conseguimos ler este documento' : 'Ainda não leio este tipo de documento',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        Text(
          [
            if (sugerido != null && !tiposAtivos.contains(sugerido)) 'Parece ${sugerido == 'edital' ? 'um edital' : 'um holerite'}.',
            c?.mensagemRecusa ?? 'Nesta versão o Letra Miúda lê apenas:',
          ].join(' '),
          textAlign: TextAlign.center,
          style: const TextStyle(color: Cores.tintaSuave),
        ),
        const SizedBox(height: 16),
        if (!reenvio)
          for (final t in tiposAtivos)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                title: Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(
                        text: nomesTipo[t],
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      TextSpan(text: ' — ${descricaoTipo[t]}'),
                    ],
                  ),
                ),
              ),
            ),
        const SizedBox(height: 16),
        FilledButton(onPressed: () => context.pushReplacement('/captura'), child: const Text('Enviar outro documento')),
        if (podeEscolher) TextButton(onPressed: () => setState(() => _manual = true), child: const Text('É um desses tipos? Escolher manualmente')),
      ],
    );
  }
}

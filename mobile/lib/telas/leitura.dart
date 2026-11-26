import 'dart:async';
import 'dart:io' show File;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../core/dominio.dart';
import '../core/modelos.dart';
import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';

/// Aviso (Fig. 5f) → leitura em três camadas (6g) → trecho-fonte (6h).
class TelaLeitura extends ConsumerStatefulWidget {
  const TelaLeitura({super.key, required this.id, this.intervalo = const Duration(milliseconds: 1500)});
  final String id;
  final Duration intervalo;
  @override
  ConsumerState<TelaLeitura> createState() => _TelaLeituraState();
}

class _TelaLeituraState extends ConsumerState<TelaLeitura> {
  LeituraDetalhe? _l;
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
      final l = await ref.read(apiProvider).leitura(widget.id);
      if (!mounted) return;
      setState(() => _l = l);
      if (l.status == 'processando') _timer = Timer(widget.intervalo, _carregar);
    } catch (e) {
      if (mounted) setState(() => _erro = e);
    }
  }

  void _atualizar(LeituraDetalhe l) {
    setState(() => _l = l);
    ref.invalidate(historicoProvider);
    if (l.status == 'processando') {
      _timer?.cancel();
      _timer = Timer(widget.intervalo, _carregar);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = _l;
    if (_erro != null) {
      return Scaffold(
        appBar: AppBar(),
        body: Padding(
          padding: const EdgeInsets.all(20),
          child: CaixaAviso(erro: true, child: Text(mensagemErro(_erro!))),
        ),
      );
    }
    if (l == null) {
      return Scaffold(
        appBar: AppBar(),
        body: const Center(child: CircularProgressIndicator()),
      );
    }
    if (!l.avisoReconhecido) return AvisoLimite(leitura: l, aoReconhecer: _atualizar);
    if (l.status == 'processando') {
      return Scaffold(
        appBar: AppBar(title: Text(l.titulo)),
        body: const Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [CircularProgressIndicator(), SizedBox(height: 12), Text('Montando a leitura em três camadas…')],
          ),
        ),
      );
    }
    if (l.status == 'falha') return _Falha(leitura: l, aoTentar: _atualizar);
    return VisaoLeitura(leitura: l);
  }
}

/// RN001/HU09 — o resultado só aparece depois do reconhecimento. Bula pede consentimento de dado de saúde.
class AvisoLimite extends ConsumerStatefulWidget {
  const AvisoLimite({super.key, required this.leitura, required this.aoReconhecer});
  final LeituraDetalhe leitura;
  final ValueChanged<LeituraDetalhe> aoReconhecer;
  @override
  ConsumerState<AvisoLimite> createState() => _AvisoLimiteState();
}

class _AvisoLimiteState extends ConsumerState<AvisoLimite> {
  bool _entendi = false;
  bool _saude = false;
  bool _enviando = false;

  @override
  Widget build(BuildContext context) {
    final a = widget.leitura.aviso;
    final pode = _entendi && (!a.exigeConsentimentoSaude || _saude) && !_enviando;
    return Scaffold(
      backgroundColor: Cores.tintaSuave,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(20),
              child: Text(
                widget.leitura.titulo,
                style: const TextStyle(color: Colors.white60, fontSize: 18, fontWeight: FontWeight.w800),
              ),
            ),
            const Spacer(),
            Material(
              color: Colors.white,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(color: Colors.black12, borderRadius: BorderRadius.circular(2)),
                      ),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'PASSO 2 DE 2',
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Cores.tintaSuave, letterSpacing: .8),
                    ),
                    const Text('Antes de ler', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 10),
                    Text(a.texto, style: const TextStyle(height: 1.4)),
                    const SizedBox(height: 8),
                    CheckboxListTile(
                      value: _entendi,
                      onChanged: (v) => setState(() => _entendi = v ?? false),
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: const Text(
                        'Entendi que é apoio à leitura, não aconselhamento profissional.',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                      ),
                    ),
                    if (a.exigeConsentimentoSaude)
                      CheckboxListTile(
                        value: _saude,
                        onChanged: (v) => setState(() => _saude = v ?? false),
                        contentPadding: EdgeInsets.zero,
                        controlAffinity: ListTileControlAffinity.leading,
                        title: const Text('Autorizo o tratamento deste dado de saúde apenas para gerar a minha leitura.', style: TextStyle(fontSize: 14)),
                      ),
                    const SizedBox(height: 8),
                    FilledButton(
                      onPressed: pode
                          ? () async {
                              setState(() => _enviando = true);
                              try {
                                widget.aoReconhecer(
                                  await ref.read(apiProvider).reconhecerAviso(widget.leitura.id, consentimentoSaude: a.exigeConsentimentoSaude ? _saude : null),
                                );
                              } catch (e) {
                                if (context.mounted) mostrarErro(context, e);
                              } finally {
                                if (mounted) setState(() => _enviando = false);
                              }
                            }
                          : null,
                      child: const Text('Ver leitura'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Falha extends ConsumerWidget {
  const _Falha({required this.leitura, required this.aoTentar});
  final LeituraDetalhe leitura;
  final ValueChanged<LeituraDetalhe> aoTentar;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(),
    body: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Text(
            'Não conseguimos montar a leitura',
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          const Text('Para não mostrar nada inventado, preferimos não exibir um resumo incompleto.', textAlign: TextAlign.center),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: () async {
              try {
                aoTentar(await ref.read(apiProvider).tentarNovamente(leitura.id));
              } catch (e) {
                if (context.mounted) mostrarErro(context, e);
              }
            },
            child: const Text('Tentar de novo'),
          ),
        ],
      ),
    ),
  );
}

/// Fig. 6g — camadas em abas de cor fixa; cada item cita cláusula e página.
class VisaoLeitura extends ConsumerStatefulWidget {
  const VisaoLeitura({super.key, required this.leitura});
  final LeituraDetalhe leitura;
  @override
  ConsumerState<VisaoLeitura> createState() => _VisaoLeituraState();
}

class _VisaoLeituraState extends ConsumerState<VisaoLeitura> {
  Camada _camada = Camada.importa;

  Future<void> _exportar() async {
    try {
      final bytes = await ref.read(apiProvider).pdfLeitura(widget.leitura.id);
      if (kIsWeb) return;
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/leitura-${widget.leitura.id.substring(0, 8)}.pdf');
      await f.writeAsBytes(bytes, flush: true);
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(f.path, mimeType: 'application/pdf')],
          subject: widget.leitura.titulo,
        ),
      );
    } catch (e) {
      if (mounted) mostrarErro(context, e);
    }
  }

  Future<void> _excluir() async {
    if (!await confirmarExclusao(context, widget.leitura.titulo)) return;
    try {
      await ref.read(apiProvider).excluirDocumento(widget.leitura.documentoId);
      ref.invalidate(historicoProvider);
      if (mounted) context.go('/historico');
    } catch (e) {
      if (mounted) mostrarErro(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.leitura;
    final itens = l.daCamada(_camada);
    String rotulo(Camada c) =>
        '${switch (c) {
          Camada.importa => 'Importa',
          Camada.risco => 'Riscos',
          Camada.podeIgnorar => 'Pode ignorar',
        }} · ${l.daCamada(c).where((i) => i.localizado).length}';
    return Scaffold(
      appBar: AppBar(
        actions: [
          TextButton(onPressed: _exportar, child: const Text('Exportar')),
          PopupMenuButton<String>(
            onSelected: (_) => _excluir(),
            itemBuilder: (_) => const [PopupMenuItem(value: 'excluir', child: Text('Excluir leitura'))],
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        children: [
          Text(l.titulo, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
          Text(
            '${l.totalPaginas} página(s) · ${l.canalOrigem == 'app' ? 'enviado pelo app' : 'enviado pelo site'} · ${DateFormat('dd/MM HH:mm', 'pt_BR').format(l.criadoEm.toLocal())}',
            style: const TextStyle(color: Cores.tintaSuave, fontSize: 13),
          ),
          const SizedBox(height: 14),
          SegmentedButton<Camada>(
            showSelectedIcon: false,
            segments: [
              for (final c in Camada.values)
                ButtonSegment(
                  value: c,
                  label: Text(
                    rotulo(c),
                    style: TextStyle(fontSize: 12, color: _camada == c ? Cores.daCamada(c) : Cores.tintaSuave, fontWeight: FontWeight.w700),
                  ),
                ),
            ],
            selected: {_camada},
            onSelectionChanged: (s) => setState(() => _camada = s.first),
            style: SegmentedButton.styleFrom(backgroundColor: Cores.papelEscuro, selectedBackgroundColor: Colors.white, side: BorderSide.none),
          ),
          const SizedBox(height: 14),
          if (itens.isEmpty)
            const Padding(
              padding: EdgeInsets.all(16),
              child: Text('Nada nesta camada.', style: TextStyle(color: Cores.tintaSuave)),
            ),
          for (final i in itens)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: CartaoItem(item: i, aoAbrir: () => abrirTrecho(context, i)),
            ),
        ],
      ),
    );
  }
}

class CartaoItem extends StatelessWidget {
  const CartaoItem({super.key, required this.item, required this.aoAbrir});
  final ItemLeitura item;
  final VoidCallback aoAbrir;

  @override
  Widget build(BuildContext context) {
    // RN002: item sem trecho verificável nunca aparece como afirmação.
    if (!item.localizado) {
      return Container(
        key: const Key('nao-localizado'),
        width: double.infinity,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: const Color(0xFFF3F4F6), borderRadius: BorderRadius.circular(12)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              item.titulo,
              style: const TextStyle(fontWeight: FontWeight.w700, color: Cores.tintaSuave),
            ),
            const Text('Não localizado no documento.', style: TextStyle(fontSize: 12, color: Cores.ignorar)),
          ],
        ),
      );
    }
    final cor = Cores.daCamada(item.camada);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: item.evidencias.isEmpty ? null : aoAbrir,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border(left: BorderSide(color: cor, width: 4)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(item.titulo, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
              if (item.texto != null) ...[const SizedBox(height: 4), Text(item.texto!, style: const TextStyle(color: Cores.tintaSuave, fontSize: 13))],
              if (item.origem != null) ...[
                const SizedBox(height: 6),
                Text(
                  'Ver trecho · ${item.origem} ›',
                  style: const TextStyle(color: Cores.importa, fontWeight: FontWeight.w700, fontSize: 12),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Fig. 6h — citação literal com a página de origem e o destaque na imagem (HU08).
Future<void> abrirTrecho(BuildContext context, ItemLeitura item) => showModalBottomSheet<void>(
  context: context,
  isScrollControlled: true,
  backgroundColor: Colors.white,
  showDragHandle: true,
  builder: (_) => DraggableScrollableSheet(
    expand: false,
    initialChildSize: .85,
    maxChildSize: .95,
    builder: (_, scroll) => TrechoFonte(item: item, scroll: scroll),
  ),
);

class TrechoFonte extends StatelessWidget {
  const TrechoFonte({super.key, required this.item, this.scroll});
  final ItemLeitura item;
  final ScrollController? scroll;

  @override
  Widget build(BuildContext context) {
    final ev = item.evidencias.first;
    final cor = Cores.daCamada(item.camada);
    return ListView(
      controller: scroll,
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      children: [
        Align(
          alignment: Alignment.centerLeft,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(color: cor.withValues(alpha: .1), borderRadius: BorderRadius.circular(6)),
            child: Text(
              item.camada.nome.toUpperCase(),
              style: TextStyle(color: cor, fontSize: 11, fontWeight: FontWeight.w800),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Text(item.titulo, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        Text(
          ['TRECHO ORIGINAL', if (item.referencia != null) item.referencia!.toUpperCase(), 'PÁGINA ${ev.paginaNumero}'].join(' · '),
          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Cores.tintaSuave, letterSpacing: .5),
        ),
        const SizedBox(height: 10),
        for (final e in item.evidencias)
          Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: Cores.papel, borderRadius: BorderRadius.circular(10)),
            child: Text(
              '“${e.trecho}”',
              style: const TextStyle(fontFamily: 'serif', fontSize: 16, height: 1.4, backgroundColor: Cores.marcaSuave),
            ),
          ),
        const SizedBox(height: 6),
        PaginaComDestaque(paginaId: ev.paginaId, destaque: ev.bbox),
        const SizedBox(height: 12),
        const Text(
          'Confira sempre no papel. Em caso de dúvida sobre o que fazer, procure um advogado ou a Defensoria Pública.',
          style: TextStyle(fontSize: 12, color: Cores.tintaSuave),
        ),
      ],
    );
  }
}

/// Imagem da página com o trecho destacado em amarelo; toque abre a página inteira com zoom.
class PaginaComDestaque extends ConsumerStatefulWidget {
  const PaginaComDestaque({super.key, required this.paginaId, this.destaque});
  final String paginaId;
  final BBox? destaque;
  @override
  ConsumerState<PaginaComDestaque> createState() => _PaginaComDestaqueState();
}

class _PaginaComDestaqueState extends ConsumerState<PaginaComDestaque> {
  late final Future<Uint8List> _bytes = ref.read(apiProvider).imagemPagina(widget.paginaId);

  Widget _pagina(Uint8List b) => LayoutBuilder(
    builder: (context, cons) {
      return Stack(
        children: [
          Image.memory(b, width: cons.maxWidth, fit: BoxFit.fitWidth),
          if (widget.destaque != null)
            Positioned.fill(
              child: LayoutBuilder(
                builder: (_, c) {
                  final d = widget.destaque!;
                  return Stack(
                    children: [
                      Positioned(
                        key: const Key('destaque'),
                        left: (d.x - .005) * c.maxWidth,
                        top: (d.y - .004) * c.maxHeight,
                        width: (d.w + .01) * c.maxWidth,
                        height: (d.h + .008) * c.maxHeight,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: Cores.marca.withValues(alpha: .45),
                            border: Border.all(color: Cores.marca, width: 2),
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
        ],
      );
    },
  );

  @override
  Widget build(BuildContext context) => FutureBuilder<Uint8List>(
    future: _bytes,
    builder: (context, s) {
      if (s.hasError) return const Text('Não foi possível carregar a página.');
      if (!s.hasData) return const AspectRatio(aspectRatio: .7, child: ColoredBox(color: Cores.papelEscuro));
      return Stack(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: DecoratedBox(
              decoration: BoxDecoration(border: Border.all(color: Colors.black12)),
              child: _pagina(s.data!),
            ),
          ),
          Positioned(
            right: 8,
            bottom: 8,
            child: FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(0, 34), padding: const EdgeInsets.symmetric(horizontal: 12)),
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  fullscreenDialog: true,
                  builder: (_) => Scaffold(
                    appBar: AppBar(title: const Text('Página inteira')),
                    body: InteractiveViewer(maxScale: 5, child: Center(child: _pagina(s.data!))),
                  ),
                ),
              ),
              child: const Text('Ver página inteira', style: TextStyle(fontSize: 12)),
            ),
          ),
        ],
      );
    },
  );
}

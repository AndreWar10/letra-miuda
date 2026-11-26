import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/dominio.dart';
import '../core/modelos.dart';
import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';

class PaginaCapturada {
  PaginaCapturada(this.nome, this.bytes, this.mime);
  final String nome;
  final Uint8List bytes;
  final String mime;
}

/// Mime pelos bytes iniciais (o servidor valida de novo).
String? mimeDe(Uint8List b) {
  if (b.length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return 'image/jpeg';
  if (b.length > 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return 'image/png';
  return null;
}

/// Fig. 4c — captura de várias páginas (HU01): câmera ou galeria, dicas de enquadramento,
/// contador e envio com progresso. Permissão negada oferece a galeria (UC002 3b).
class TelaCaptura extends ConsumerStatefulWidget {
  const TelaCaptura({super.key, this.abrirCamera = true});
  final bool abrirCamera;
  @override
  ConsumerState<TelaCaptura> createState() => _TelaCapturaState();
}

class _TelaCapturaState extends ConsumerState<TelaCaptura> {
  final List<PaginaCapturada> _paginas = [];
  double? _progresso;
  String? _erro;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.abrirCamera ? _fotografar() : _galeria());
  }

  int get _bytes => _paginas.fold(0, (s, p) => s + p.bytes.length);

  Future<void> _adicionar(List<({String nome, Uint8List bytes})> novas) async {
    setState(() => _erro = null);
    for (final n in novas) {
      if (_paginas.length >= maxPaginas) {
        setState(() => _erro = 'Limite de $maxPaginas páginas atingido.');
        break;
      }
      final mime = mimeDe(n.bytes);
      if (mime == null) {
        setState(() => _erro = 'Não foi possível usar “${n.nome}”: esse formato não é aceito. Use JPG ou PNG.');
        continue;
      }
      if (_bytes + n.bytes.length > maxBytes) {
        setState(() => _erro = 'O envio passaria de 20 MB. Conclua com as páginas atuais.');
        break;
      }
      setState(() => _paginas.add(PaginaCapturada(n.nome, n.bytes, mime)));
    }
  }

  Future<void> _fotografar() async {
    try {
      final f = await ref.read(seletorImagensProvider).fotografar();
      if (f != null) await _adicionar([(nome: f.name, bytes: await f.readAsBytes())]);
    } on PlatformException catch (e) {
      if (e.code.contains('denied') || e.code.contains('access')) {
        setState(() => _erro = 'Sem permissão para usar a câmera. Você pode liberar nas configurações ou escolher imagens da galeria.');
      } else {
        setState(() => _erro = 'Não foi possível abrir a câmera. Escolha imagens da galeria.');
      }
    }
  }

  Future<void> _galeria() async {
    final fs = await ref.read(seletorImagensProvider).daGaleria();
    await _adicionar([for (final f in fs) (nome: f.name, bytes: await f.readAsBytes())]);
  }

  Future<void> _concluir() async {
    setState(() {
      _progresso = 0;
      _erro = null;
    });
    try {
      final doc = await ref.read(apiProvider).enviar([
        for (final p in _paginas) ArquivoEnvio(nome: p.nome, bytes: p.bytes, mime: p.mime),
      ], progresso: (v) => mounted ? setState(() => _progresso = v) : null);
      ref.invalidate(historicoProvider);
      if (mounted) context.pushReplacement('/documentos/${doc.id}');
    } catch (e) {
      setState(() {
        _progresso = null;
        _erro = mensagemErro(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final enviando = _progresso != null;
    return Scaffold(
      backgroundColor: const Color(0xFF111111),
      appBar: AppBar(
        backgroundColor: const Color(0xFF111111),
        foregroundColor: Colors.white,
        leading: TextButton(
          onPressed: enviando ? null : () => context.pop(),
          child: const Text('Cancelar', style: TextStyle(color: Colors.white)),
        ),
        leadingWidth: 96,
        centerTitle: true,
        title: Text(_paginas.isEmpty ? 'Página 1' : 'Página ${_paginas.length + 1}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: _paginas.isEmpty
                  ? const _Dicas()
                  : GridView.builder(
                      padding: const EdgeInsets.all(16),
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 3,
                        mainAxisSpacing: 10,
                        crossAxisSpacing: 10,
                        childAspectRatio: .72,
                      ),
                      itemCount: _paginas.length,
                      itemBuilder: (_, i) => Stack(
                        fit: StackFit.expand,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: Image.memory(_paginas[i].bytes, fit: BoxFit.cover),
                          ),
                          Positioned(
                            left: 6,
                            bottom: 6,
                            child: CircleAvatar(
                              radius: 11,
                              backgroundColor: Cores.marca,
                              child: Text('${i + 1}', style: const TextStyle(fontSize: 11, color: Cores.tinta)),
                            ),
                          ),
                          if (!enviando)
                            Positioned(
                              right: 0,
                              top: 0,
                              child: IconButton(
                                tooltip: 'Remover página ${i + 1}',
                                icon: const Icon(Icons.close, color: Colors.white, size: 18),
                                style: IconButton.styleFrom(backgroundColor: Colors.black54),
                                onPressed: () => setState(() => _paginas.removeAt(i)),
                              ),
                            ),
                        ],
                      ),
                    ),
            ),
            if (_erro != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: CaixaAviso(erro: true, child: Text(_erro!)),
              ),
            if (enviando)
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    LinearProgressIndicator(value: _progresso, color: Cores.marca, backgroundColor: Colors.white24),
                    const SizedBox(height: 6),
                    Text('Enviando… ${(_progresso! * 100).round()}%', style: const TextStyle(color: Colors.white70, fontSize: 12)),
                  ],
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              child: Row(
                children: [
                  IconButton.filledTonal(tooltip: 'Galeria', onPressed: enviando ? null : _galeria, icon: const Icon(Icons.photo_library_outlined)),
                  const Spacer(),
                  Semantics(
                    button: true,
                    label: 'Fotografar página',
                    child: GestureDetector(
                      onTap: enviando || _paginas.length >= maxPaginas ? null : _fotografar,
                      child: Container(
                        width: 72,
                        height: 72,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 4),
                        ),
                        child: const Padding(
                          padding: EdgeInsets.all(4),
                          child: CircleAvatar(backgroundColor: Colors.white),
                        ),
                      ),
                    ),
                  ),
                  const Spacer(),
                  TextButton(
                    onPressed: _paginas.isEmpty || enviando ? null : _concluir,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text(
                          'Concluir',
                          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
                        ),
                        Text('${_paginas.length} página${_paginas.length == 1 ? '' : 's'}', style: const TextStyle(color: Colors.white70, fontSize: 11)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Dicas extends StatelessWidget {
  const _Dicas();

  @override
  Widget build(BuildContext context) => Center(
    child: Container(
      margin: const EdgeInsets.all(28),
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        border: Border.all(color: Cores.marca, width: 3),
        borderRadius: BorderRadius.circular(12),
      ),
      child: const Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.document_scanner_outlined, color: Cores.marca, size: 48),
          SizedBox(height: 12),
          Text(
            'Dicas para uma boa leitura',
            style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16),
          ),
          SizedBox(height: 12),
          _Dica('Papel plano, sem dobras'),
          _Dica('Boa luz, sem reflexo do flash'),
          _Dica('Os 4 cantos visíveis'),
          _Dica('Uma página por foto, na ordem'),
        ],
      ),
    ),
  );
}

class _Dica extends StatelessWidget {
  const _Dica(this.texto);
  final String texto;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        const Icon(Icons.check_circle, color: Cores.marca, size: 16),
        const SizedBox(width: 8),
        Text(texto, style: const TextStyle(color: Colors.white70)),
      ],
    ),
  );
}

import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:letra_miuda/core/dominio.dart';
import 'package:letra_miuda/core/modelos.dart';
import 'package:letra_miuda/telas/captura.dart';

import 'apoio.dart';

void main() {
  test('LeituraDetalhe lê camadas, evidências e bbox', () {
    final l = LeituraDetalhe.fromJson(leituraJson());
    expect(l.avisoReconhecido, isTrue);
    expect(l.daCamada(Camada.importa), hasLength(1));
    expect(l.daCamada(Camada.risco), hasLength(2));
    final multa = l.daCamada(Camada.risco).first;
    expect(multa.origem, 'Cláusula 9ª, p. 2');
    expect(multa.evidencias.first.bbox!.y, closeTo(.1, 1e-9));
  });

  test('itens ficam nulos enquanto o aviso não é reconhecido (RN001)', () {
    final l = LeituraDetalhe.fromJson(leituraJson(avisoReconhecido: false));
    expect(l.itens, isNull);
    expect(l.daCamada(Camada.importa), isEmpty);
  });

  test('item não localizado não tem origem', () {
    final nl = LeituraDetalhe.fromJson(leituraJson()).daCamada(Camada.risco).last;
    expect(nl.localizado, isFalse);
    expect(nl.origem, isNull);
  });

  test('Camada.de mapeia códigos da API', () {
    expect(Camada.de('pode_ignorar'), Camada.podeIgnorar);
    expect(Camada.de('risco'), Camada.risco);
  });

  test('mimeDe identifica JPG/PNG pelos bytes e recusa o resto', () {
    expect(mimeDe(pngMinimo), 'image/png');
    expect(mimeDe(Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0])), 'image/jpeg');
    expect(mimeDe(Uint8List.fromList([0x25, 0x50, 0x44, 0x46])), isNull);
  });
}

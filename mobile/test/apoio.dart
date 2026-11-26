import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:letra_miuda/core/api.dart';
import 'package:letra_miuda/core/modelos.dart';
import 'package:letra_miuda/core/tema.dart';
import 'package:letra_miuda/estado.dart';

/// PNG 1x1 válido.
final pngMinimo = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');

Map<String, dynamic> leituraJson({bool avisoReconhecido = true, bool saude = false, String tipo = 'contrato'}) => {
  'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'documentoId': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'titulo': 'Contrato de locação residencial',
  'tipo': tipo,
  'canalOrigem': 'app',
  'status': 'concluida',
  'criadoEm': '2026-10-08T12:00:00Z',
  'totalRiscos': 1,
  'avisoPendente': !avisoReconhecido,
  'totalPaginas': 2,
  'paginas': [
    {'id': 'p1', 'numero': 1, 'largura': 900, 'altura': 1270},
    {'id': 'p2', 'numero': 2, 'largura': 900, 'altura': 1270},
  ],
  'aviso': {'texto': 'Não é parecer jurídico.', 'reconhecidoEm': avisoReconhecido ? '2026-10-08T12:01:00Z' : null, 'exigeConsentimentoSaude': saude},
  'modeloIa': 'teste',
  'itens': !avisoReconhecido
      ? null
      : [
          {
            'id': 'i1',
            'camada': 'importa',
            'rubrica': 'valor',
            'titulo': 'Aluguel de R\$ 1.800,00',
            'texto': 'Pago até o dia 5.',
            'localizado': true,
            'referencia': 'Cláusula 3ª',
            'evidencias': [
              {
                'id': 'e1',
                'paginaId': 'p1',
                'paginaNumero': 1,
                'trecho': 'O valor do aluguel mensal é de R\$ 1.800,00',
                'bbox': {'x': .1, 'y': .2, 'w': .7, 'h': .02},
              },
            ],
          },
          {
            'id': 'i2',
            'camada': 'risco',
            'rubrica': 'multa',
            'titulo': 'Multa se sair antes do prazo: 3 aluguéis',
            'texto': null,
            'localizado': true,
            'referencia': 'Cláusula 9ª',
            'evidencias': [
              {
                'id': 'e2',
                'paginaId': 'p2',
                'paginaNumero': 2,
                'trecho': 'multa equivalente a 3 (três) aluguéis',
                'bbox': {'x': .1, 'y': .1, 'w': .7, 'h': .03},
              },
            ],
          },
          {
            'id': 'i3',
            'camada': 'risco',
            'rubrica': 'garantias',
            'titulo': 'Prazo para devolver a caução',
            'texto': 'Não localizado no documento.',
            'localizado': false,
            'referencia': null,
            'evidencias': [],
          },
        ],
};

/// API falsa: registra chamadas e devolve respostas configuradas.
class ApiFalsa extends ClienteApi {
  ApiFalsa() : super(cofre: CofreMemoria(), baseUrl: 'http://teste');

  final chamadas = <String>[];
  Documento? documentoResposta;
  LeituraDetalhe? leituraResposta;
  Documento? confirmarResposta;
  List<HistoricoItem> historicoResposta = [];

  @override
  Future<Documento> documento(String id) async {
    chamadas.add('documento $id');
    return documentoResposta!;
  }

  @override
  Future<Documento> confirmarTipo(String id, String? tipo) async {
    chamadas.add('confirmar $id ${tipo ?? 'nenhum'}');
    return confirmarResposta ?? documentoResposta!;
  }

  @override
  Future<LeituraDetalhe> leitura(String id) async => leituraResposta!;

  @override
  Future<LeituraDetalhe> reconhecerAviso(String id, {bool? consentimentoSaude}) async {
    chamadas.add('aviso $id saude=$consentimentoSaude');
    return LeituraDetalhe.fromJson(leituraJson());
  }

  @override
  Future<Uint8List> imagemPagina(String paginaId) async {
    chamadas.add('imagem $paginaId');
    return pngMinimo;
  }

  @override
  Future<List<HistoricoItem>> historico() async => historicoResposta;

  @override
  Future<Documento> enviar(List<ArquivoEnvio> arquivos, {void Function(double)? progresso}) async {
    chamadas.add('enviar ${arquivos.length}');
    progresso?.call(1);
    return documentoResposta!;
  }
}

class SeletorFalso implements SeletorImagens {
  List<XFile> galeria = [];
  XFile? foto;
  @override
  Future<XFile?> fotografar() async => foto;
  @override
  Future<List<XFile>> daGaleria() async => galeria;
}

Widget envolver(Widget filho, {required ApiFalsa api, SeletorImagens? seletor}) => ProviderScope(
  overrides: [apiProvider.overrideWithValue(api), if (seletor != null) seletorImagensProvider.overrideWithValue(seletor)],
  child: MaterialApp(theme: temaLetraMiuda(), home: filho),
);

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:letra_miuda/core/modelos.dart';
import 'package:letra_miuda/telas/captura.dart';
import 'package:letra_miuda/telas/documento.dart';
import 'package:letra_miuda/telas/leitura.dart';

import 'apoio.dart';

Documento doc({String status = 'aguardando_confirmacao', String? sugerido = 'contrato', String confianca = 'alta', String? motivo, String? leituraId}) =>
    Documento.fromJson({
      'id': 'd1',
      'canalOrigem': 'app',
      'status': status,
      'totalPaginas': 3,
      'leituraId': leituraId,
      'classificacao': {
        'tipoSugerido': sugerido,
        'confianca': confianca,
        'tipoConfirmado': null,
        'motivoRecusa': motivo,
        'mensagemRecusa': motivo == null ? null : 'Mensagem da recusa.',
      },
    });

void main() {
  setUpAll(() => initializeDateFormatting('pt_BR'));

  group('Leitura em três camadas (Fig. 6g/6h)', () {
    testWidgets('abas mostram as contagens e "não localizado" não vira afirmação (RN002)', (t) async {
      final api = ApiFalsa();
      await t.pumpWidget(envolver(VisaoLeitura(leitura: LeituraDetalhe.fromJson(leituraJson())), api: api));
      expect(find.text('Importa · 1'), findsOneWidget);
      expect(find.text('Riscos · 1'), findsOneWidget);
      expect(find.text('Aluguel de R\$ 1.800,00'), findsOneWidget);
      expect(find.text('Ver trecho · Cláusula 3ª, p. 1 ›'), findsOneWidget);

      await t.tap(find.text('Riscos · 1'));
      await t.pumpAndSettle();
      expect(find.text('Multa se sair antes do prazo: 3 aluguéis'), findsOneWidget);
      final nl = find.byKey(const Key('nao-localizado'));
      expect(nl, findsOneWidget);
      expect(find.descendant(of: nl, matching: find.text('Não localizado no documento.')), findsOneWidget);
    });

    testWidgets('tocar no item abre o trecho literal com página e destaque (HU08)', (t) async {
      final api = ApiFalsa();
      await t.pumpWidget(envolver(VisaoLeitura(leitura: LeituraDetalhe.fromJson(leituraJson())), api: api));
      await t.tap(find.text('Riscos · 1'));
      await t.pumpAndSettle();
      await t.tap(find.text('Multa se sair antes do prazo: 3 aluguéis'));
      await t.pumpAndSettle();
      expect(find.text('TRECHO ORIGINAL · CLÁUSULA 9ª · PÁGINA 2'), findsOneWidget);
      expect(find.text('“multa equivalente a 3 (três) aluguéis”'), findsOneWidget);
      expect(api.chamadas, contains('imagem p2'));
      expect(find.byKey(const Key('destaque')), findsOneWidget);
    });
  });

  group('Aviso de limite profissional (RN001 / HU09)', () {
    testWidgets('só libera depois do reconhecimento', (t) async {
      final api = ApiFalsa();
      LeituraDetalhe? liberada;
      await t.pumpWidget(
        envolver(
          AvisoLimite(leitura: LeituraDetalhe.fromJson(leituraJson(avisoReconhecido: false)), aoReconhecer: (l) => liberada = l),
          api: api,
        ),
      );
      final botao = find.widgetWithText(FilledButton, 'Ver leitura');
      expect(t.widget<FilledButton>(botao).onPressed, isNull);
      await t.tap(find.textContaining('Entendi que é apoio'));
      await t.pump();
      expect(t.widget<FilledButton>(botao).onPressed, isNotNull);
      await t.tap(botao);
      await t.pumpAndSettle();
      expect(liberada, isNotNull);
      expect(api.chamadas.last, contains('saude=null'));
    });

    testWidgets('bula exige consentimento de dado de saúde', (t) async {
      final api = ApiFalsa();
      await t.pumpWidget(
        envolver(
          AvisoLimite(
            leitura: LeituraDetalhe.fromJson(leituraJson(avisoReconhecido: false, saude: true, tipo: 'bula')),
            aoReconhecer: (_) {},
          ),
          api: api,
        ),
      );
      final botao = find.widgetWithText(FilledButton, 'Ver leitura');
      await t.tap(find.textContaining('Entendi que é apoio'));
      await t.pump();
      expect(t.widget<FilledButton>(botao).onPressed, isNull);
      await t.tap(find.textContaining('dado de saúde'));
      await t.pump();
      await t.tap(botao);
      await t.pumpAndSettle();
      expect(api.chamadas.last, contains('saude=true'));
    });
  });

  group('Confirmação do tipo (UC003 / Fig. 5e)', () {
    testWidgets('sugestão com confiança alta vem marcada', (t) async {
      final api = ApiFalsa();
      await t.pumpWidget(
        envolver(
          Scaffold(body: ConfirmarTipo(doc: doc())),
          api: api,
        ),
      );
      expect(find.text('Confiança alta'), findsOneWidget);
      expect(find.textContaining('Parece um'), findsOneWidget);
      expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Confirmar tipo')).onPressed, isNotNull);
    });

    testWidgets('confiança baixa pede escolha manual', (t) async {
      final api = ApiFalsa();
      await t.pumpWidget(
        envolver(
          Scaffold(
            body: ConfirmarTipo(
              doc: doc(confianca: 'baixa', sugerido: 'bula'),
            ),
          ),
          api: api,
        ),
      );
      expect(find.text('Qual é o tipo deste documento?'), findsOneWidget);
      expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Confirmar tipo')).onPressed, isNull);
      await t.tap(find.text('Conta de consumo'));
      await t.pump();
      expect(t.widget<FilledButton>(find.widgetWithText(FilledButton, 'Confirmar tipo')).onPressed, isNotNull);
    });
  });

  group('Recusa (RN004 / Fig. 6i)', () {
    testWidgets('lista os tipos aceitos e oferece escolha manual', (t) async {
      await t.pumpWidget(
        envolver(
          Scaffold(
            body: TelaRecusa(
              doc: doc(status: 'recusado', sugerido: 'holerite', motivo: 'tipo_nao_suportado'),
            ),
          ),
          api: ApiFalsa(),
        ),
      );
      expect(find.text('Ainda não leio este tipo de documento'), findsOneWidget);
      expect(find.textContaining('Parece um holerite'), findsOneWidget);
      expect(find.text('Enviar outro documento'), findsOneWidget);
      await t.tap(find.text('É um desses tipos? Escolher manualmente'));
      await t.pump();
      expect(find.text('Escolha o tipo'), findsOneWidget);
    });

    testWidgets('foto ilegível pede nova captura sem escolha manual (RN006)', (t) async {
      await t.pumpWidget(
        envolver(
          Scaffold(
            body: TelaRecusa(
              doc: doc(status: 'recusado', sugerido: null, motivo: 'ilegivel'),
            ),
          ),
          api: ApiFalsa(),
        ),
      );
      expect(find.text('Não conseguimos ler este documento'), findsOneWidget);
      expect(find.text('É um desses tipos? Escolher manualmente'), findsNothing);
    });
  });

  group('Captura (HU01)', () {
    testWidgets('acumula páginas da galeria e recusa formato inválido', (t) async {
      final seletor = SeletorFalso()
        ..galeria = [
          XFile.fromData(pngMinimo, name: 'p1.png', path: 'p1.png'),
          XFile.fromData(pngMinimo, name: 'p2.png', path: 'p2.png'),
          XFile.fromData(pngMinimo.sublist(4), name: 'foto.heic', path: 'foto.heic'),
        ];
      await t.pumpWidget(envolver(const TelaCaptura(abrirCamera: false), api: ApiFalsa(), seletor: seletor));
      await t.pumpAndSettle();
      expect(find.text('2 páginas'), findsOneWidget);
      expect(find.textContaining('“foto.heic”'), findsOneWidget);
      await t.tap(find.byTooltip('Remover página 2'));
      await t.pump();
      expect(find.text('1 página'), findsOneWidget);
    });
  });
}

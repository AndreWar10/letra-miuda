import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:letra_miuda/core/api.dart';

/// Adaptador HTTP falso: responde conforme a rota e registra os pedidos.
class AdaptadorFalso implements HttpClientAdapter {
  AdaptadorFalso(this.responder);
  final ResponseBody Function(RequestOptions o) responder;
  final pedidos = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<Uint8List>? body, Future<void>? cancel) async {
    pedidos.add(o);
    return responder(o);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody json(int status, Object corpo) => ResponseBody.fromString(
  jsonEncode(corpo),
  status,
  headers: {
    Headers.contentTypeHeader: ['application/json'],
  },
);

const sessao = {
  'accessToken': 'novo-access',
  'refreshToken': 'novo-refresh',
  'expiraEm': '2026-01-01T00:00:00Z',
  'usuario': {'id': 'u1', 'nome': 'Ana', 'email': 'ana@ex.com'},
};

void main() {
  late CofreMemoria cofre;
  setUp(() => cofre = CofreMemoria());

  ClienteApi cliente(AdaptadorFalso a) {
    final dio = Dio(BaseOptions(baseUrl: 'http://api'))..httpClientAdapter = a;
    return ClienteApi(cofre: cofre, dio: dio);
  }

  test('envia canal "app" e o token de acesso', () async {
    final a = AdaptadorFalso((_) => json(200, []));
    final c = cliente(a)..accessToken = 'abc';
    await c.historico();
    expect(a.pedidos.single.headers['x-canal'], 'app');
    expect(a.pedidos.single.headers['authorization'], 'Bearer abc');
  });

  test('login guarda o refresh token no cofre', () async {
    final c = cliente(AdaptadorFalso((_) => json(200, sessao)));
    final s = await c.entrar('ana@ex.com', 'senha123');
    expect(s.usuario.nome, 'Ana');
    expect(c.accessToken, 'novo-access');
    expect(await cofre.lerRefresh(), 'novo-refresh');
  });

  test('em 401, renova a sessão com o refresh e repete a chamada', () async {
    cofre.valor = 'refresh-antigo';
    var primeira = true;
    final a = AdaptadorFalso((o) {
      if (o.path == '/auth/refresh') return json(200, sessao);
      if (primeira) {
        primeira = false;
        return json(401, {'erro': 'nao_autorizado', 'mensagem': 'x'});
      }
      return json(200, []);
    });
    final c = cliente(a)..accessToken = 'velho';
    expect(await c.historico(), isEmpty);
    expect(a.pedidos.map((p) => p.path), ['/historico', '/auth/refresh', '/historico']);
    expect(a.pedidos.last.headers['authorization'], 'Bearer novo-access');
    expect(await cofre.lerRefresh(), 'novo-refresh');
  });

  test('refresh recusado encerra a sessão local e avisa', () async {
    cofre.valor = 'refresh-revogado';
    final a = AdaptadorFalso((o) => json(401, {'erro': 'nao_autorizado', 'mensagem': 'Sua sessão expirou.'}));
    var expirou = false;
    final c = cliente(a)..aoExpirar = () => expirou = true;
    await expectLater(c.historico(), throwsA(isA<ErroApi>()));
    expect(expirou, isTrue);
    expect(await cofre.lerRefresh(), isNull);
  });

  test('erro de validação traz a mensagem em linguagem simples', () async {
    final c = cliente(AdaptadorFalso((_) => json(415, {'erro': 'formato_invalido', 'mensagem': 'Esse formato não é aceito.'})));
    await expectLater(c.documento('x'), throwsA(isA<ErroApi>().having((e) => e.mensagem, 'mensagem', 'Esse formato não é aceito.')));
  });

  test('erro 5xx não expõe detalhe técnico', () async {
    final c = cliente(AdaptadorFalso((_) => ResponseBody.fromString('stack trace', 502)));
    await expectLater(c.documento('x'), throwsA(isA<ErroApi>().having((e) => e.mensagem, 'mensagem', contains('indisponível'))));
  });
}

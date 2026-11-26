import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http_parser/http_parser.dart';

import 'modelos.dart';

/// URL da API: --dart-define=API_URL=... ; no emulador Android, 10.0.2.2 aponta para o computador.
String urlApiPadrao() {
  const definida = String.fromEnvironment('API_URL');
  if (definida.isNotEmpty) return definida;
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:3333';
  return 'http://localhost:3333';
}

class ErroApi implements Exception {
  ErroApi(this.status, this.codigo, this.mensagem);
  final int status;
  final String codigo;
  final String mensagem;
  @override
  String toString() => mensagem;
}

/// Guarda o refresh token. No aparelho usa o Keychain/Keystore (flutter_secure_storage).
abstract class CofreTokens {
  Future<String?> lerRefresh();
  Future<void> salvarRefresh(String? token);
}

class CofreSeguro implements CofreTokens {
  static const _chave = 'lm_refresh';
  final _s = const FlutterSecureStorage();
  @override
  Future<String?> lerRefresh() => _s.read(key: _chave);
  @override
  Future<void> salvarRefresh(String? token) => token == null ? _s.delete(key: _chave) : _s.write(key: _chave, value: token);
}

class CofreMemoria implements CofreTokens {
  String? valor;
  @override
  Future<String?> lerRefresh() async => valor;
  @override
  Future<void> salvarRefresh(String? token) async => valor = token;
}

/// Cliente HTTP: envia canal "app", injeta o access token e renova a sessão uma vez em caso de 401.
class ClienteApi {
  ClienteApi({required this.cofre, Dio? dio, String? baseUrl})
    : dio =
          dio ??
          Dio(BaseOptions(baseUrl: baseUrl ?? urlApiPadrao(), connectTimeout: const Duration(seconds: 15), receiveTimeout: const Duration(seconds: 60))) {
    this.dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, h) {
          o.headers['x-canal'] = 'app';
          if (accessToken != null && !o.path.startsWith('/auth/refresh')) o.headers['authorization'] = 'Bearer $accessToken';
          h.next(o);
        },
        onError: (e, h) async {
          final req = e.requestOptions;
          final renovavel = e.response?.statusCode == 401 && !req.path.startsWith('/auth/') && req.extra['repetida'] != true;
          if (renovavel && await renovar() != null) {
            req.extra['repetida'] = true;
            req.headers['authorization'] = 'Bearer $accessToken';
            try {
              return h.resolve(await this.dio.fetch(req));
            } on DioException catch (e2) {
              return h.next(e2);
            }
          }
          if (renovavel) aoExpirar?.call();
          h.next(e);
        },
      ),
    );
  }

  final Dio dio;
  final CofreTokens cofre;
  String? accessToken;
  VoidCallback? aoExpirar;
  Future<Sessao?>? _renovando;

  Future<Sessao?> renovar() => _renovando ??= _renovar().whenComplete(() => _renovando = null);

  Future<Sessao?> _renovar() async {
    final refresh = await cofre.lerRefresh();
    if (refresh == null) return null;
    try {
      final r = await dio.post<Map<String, dynamic>>('/auth/refresh', data: {'refreshToken': refresh});
      return _aplicar(Sessao.fromJson(r.data!));
    } on DioException {
      accessToken = null;
      await cofre.salvarRefresh(null);
      return null;
    }
  }

  Future<Sessao> _aplicar(Sessao s) async {
    accessToken = s.accessToken;
    await cofre.salvarRefresh(s.refreshToken);
    return s;
  }

  Future<T> _chamar<T>(Future<T> Function() f) async {
    try {
      return await f();
    } on DioException catch (e) {
      throw traduzirErro(e);
    }
  }

  static ErroApi traduzirErro(DioException e) {
    final r = e.response;
    if (r == null) return ErroApi(0, 'sem_conexao', 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.');
    final d = r.data;
    if ((r.statusCode ?? 500) >= 500) return ErroApi(r.statusCode!, 'indisponivel', 'O serviço está indisponível no momento. Tente de novo em instantes.');
    if (d is Map && d['mensagem'] is String) return ErroApi(r.statusCode!, (d['erro'] ?? 'erro') as String, d['mensagem'] as String);
    return ErroApi(r.statusCode ?? 0, 'erro', 'Não foi possível concluir.');
  }

  /* ----- auth ----- */
  Future<Sessao> entrar(String email, String senha) =>
      _chamar(() async => _aplicar(Sessao.fromJson((await dio.post<Map<String, dynamic>>('/auth/login', data: {'email': email, 'senha': senha})).data!)));

  Future<Sessao> cadastrar(String nome, String email, String senha) => _chamar(
    () async => _aplicar(
      Sessao.fromJson(
        (await dio.post<Map<String, dynamic>>('/auth/cadastro', data: {'nome': nome, 'email': email, 'senha': senha, 'aceitePolitica': true})).data!,
      ),
    ),
  );

  Future<void> sair() async {
    try {
      await dio.post<void>('/auth/logout', data: {});
    } catch (_) {
      /* encerra local de qualquer jeito */
    }
    accessToken = null;
    await cofre.salvarRefresh(null);
  }

  Future<void> esqueciSenha(String email) => _chamar(() => dio.post<void>('/auth/esqueci-senha', data: {'email': email}));

  /* ----- conta ----- */
  Future<void> excluirConta(String senha) => _chamar(() async {
    await dio.delete<void>('/conta', data: {'senha': senha});
    accessToken = null;
    await cofre.salvarRefresh(null);
  });

  /* ----- documentos / leituras ----- */
  Future<List<HistoricoItem>> historico() =>
      _chamar(() async => ((await dio.get<List<dynamic>>('/historico')).data!).map((e) => HistoricoItem.fromJson(e as Map<String, dynamic>)).toList());

  Future<Documento> documento(String id) => _chamar(() async => Documento.fromJson((await dio.get<Map<String, dynamic>>('/documentos/$id')).data!));

  Future<Documento> enviar(List<ArquivoEnvio> arquivos, {void Function(double)? progresso}) => _chamar(() async {
    final form = FormData();
    for (final a in arquivos) {
      final partes = a.mime.split('/');
      form.files.add(MapEntry('arquivo', MultipartFile.fromBytes(a.bytes, filename: a.nome, contentType: MediaType(partes[0], partes[1]))));
    }
    final r = await dio.post<Map<String, dynamic>>('/documentos', data: form, onSendProgress: (e, t) => t > 0 ? progresso?.call(e / t) : null);
    return Documento.fromJson(r.data!);
  });

  Future<Documento> confirmarTipo(String id, String? tipo) => _chamar(
    () async => Documento.fromJson(
      (await dio.post<Map<String, dynamic>>('/documentos/$id/confirmar-tipo', data: tipo == null ? {'nenhum': true} : {'tipo': tipo})).data!,
    ),
  );

  Future<void> excluirDocumento(String id) => _chamar(() => dio.delete<void>('/documentos/$id'));

  Future<LeituraDetalhe> leitura(String id) => _chamar(() async => LeituraDetalhe.fromJson((await dio.get<Map<String, dynamic>>('/leituras/$id')).data!));

  Future<LeituraDetalhe> reconhecerAviso(String id, {bool? consentimentoSaude}) => _chamar(
    () async => LeituraDetalhe.fromJson((await dio.post<Map<String, dynamic>>('/leituras/$id/aviso', data: {'consentimentoSaude': ?consentimentoSaude})).data!),
  );

  Future<LeituraDetalhe> tentarNovamente(String id) =>
      _chamar(() async => LeituraDetalhe.fromJson((await dio.post<Map<String, dynamic>>('/leituras/$id/tentar-novamente', data: {})).data!));

  Future<Uint8List> imagemPagina(String paginaId) => _chamar(
    () async => Uint8List.fromList((await dio.get<List<int>>('/paginas/$paginaId/imagem', options: Options(responseType: ResponseType.bytes))).data!),
  );

  Future<Uint8List> pdfLeitura(String id) =>
      _chamar(() async => Uint8List.fromList((await dio.get<List<int>>('/leituras/$id/pdf', options: Options(responseType: ResponseType.bytes))).data!));
}

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import 'core/api.dart';
import 'core/modelos.dart';

/// Cliente da API (sobrescrito nos testes).
final apiProvider = Provider<ClienteApi>((ref) => ClienteApi(cofre: CofreSeguro()));

class EstadoAuth {
  const EstadoAuth({this.usuario, this.carregando = false});
  final Usuario? usuario;
  final bool carregando;
  bool get autenticado => usuario != null;
}

class AuthNotifier extends Notifier<EstadoAuth> {
  late ClienteApi _api;

  @override
  EstadoAuth build() {
    _api = ref.watch(apiProvider);
    _api.aoExpirar = () => state = const EstadoAuth();
    _restaurar();
    return const EstadoAuth(carregando: true);
  }

  /// Restaura a sessão a partir do refresh token guardado no cofre do aparelho.
  Future<void> _restaurar() async {
    final s = await _api.renovar();
    state = EstadoAuth(usuario: s?.usuario);
  }

  Future<void> entrar(String email, String senha) async => state = EstadoAuth(usuario: (await _api.entrar(email, senha)).usuario);

  Future<void> cadastrar(String nome, String email, String senha) async => state = EstadoAuth(usuario: (await _api.cadastrar(nome, email, senha)).usuario);

  Future<void> sair() async {
    await _api.sair();
    state = const EstadoAuth();
  }

  void encerrarLocal() => state = const EstadoAuth();
}

final authProvider = NotifierProvider<AuthNotifier, EstadoAuth>(AuthNotifier.new);

final historicoProvider = FutureProvider.autoDispose<List<HistoricoItem>>((ref) => ref.watch(apiProvider).historico());

/// Origem das imagens (câmera/galeria) — interface para testes sem plugin nativo.
abstract class SeletorImagens {
  Future<XFile?> fotografar();
  Future<List<XFile>> daGaleria();
}

class SeletorImagensPadrao implements SeletorImagens {
  final _picker = ImagePicker();
  @override
  Future<XFile?> fotografar() => _picker.pickImage(source: ImageSource.camera, imageQuality: 85, maxWidth: 2200, requestFullMetadata: false);
  @override
  Future<List<XFile>> daGaleria() => _picker.pickMultiImage(imageQuality: 85, maxWidth: 2200, requestFullMetadata: false);
}

final seletorImagensProvider = Provider<SeletorImagens>((ref) => SeletorImagensPadrao());

/// Ponte para o go_router reavaliar redirecionamentos quando a autenticação muda.
class AuthListenable extends ValueNotifier<EstadoAuth> {
  AuthListenable(super.value);
}

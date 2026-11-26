import 'dominio.dart';

/// Modelos imutáveis da API (contratos em packages/contracts/src/api.ts).

class Usuario {
  const Usuario({required this.id, required this.nome, required this.email});
  final String id;
  final String nome;
  final String email;

  factory Usuario.fromJson(Map<String, dynamic> j) => Usuario(id: j['id'] as String, nome: j['nome'] as String, email: j['email'] as String);
}

class Sessao {
  const Sessao({required this.accessToken, required this.refreshToken, required this.usuario});
  final String accessToken;
  final String refreshToken;
  final Usuario usuario;

  factory Sessao.fromJson(Map<String, dynamic> j) => Sessao(
    accessToken: j['accessToken'] as String,
    refreshToken: j['refreshToken'] as String,
    usuario: Usuario.fromJson(j['usuario'] as Map<String, dynamic>),
  );
}

class Classificacao {
  const Classificacao({this.tipoSugerido, required this.confianca, this.tipoConfirmado, this.motivoRecusa, this.mensagemRecusa});
  final String? tipoSugerido;
  final String confianca;
  final String? tipoConfirmado;
  final String? motivoRecusa;
  final String? mensagemRecusa;

  factory Classificacao.fromJson(Map<String, dynamic> j) => Classificacao(
    tipoSugerido: j['tipoSugerido'] as String?,
    confianca: j['confianca'] as String,
    tipoConfirmado: j['tipoConfirmado'] as String?,
    motivoRecusa: j['motivoRecusa'] as String?,
    mensagemRecusa: j['mensagemRecusa'] as String?,
  );
}

class Documento {
  const Documento({required this.id, required this.canalOrigem, required this.status, required this.totalPaginas, this.classificacao, this.leituraId});
  final String id;
  final String canalOrigem;
  final String status;
  final int totalPaginas;
  final Classificacao? classificacao;
  final String? leituraId;

  bool get emAndamento => statusEmAndamento.contains(status);

  factory Documento.fromJson(Map<String, dynamic> j) => Documento(
    id: j['id'] as String,
    canalOrigem: j['canalOrigem'] as String,
    status: j['status'] as String,
    totalPaginas: j['totalPaginas'] as int,
    classificacao: j['classificacao'] == null ? null : Classificacao.fromJson(j['classificacao'] as Map<String, dynamic>),
    leituraId: j['leituraId'] as String?,
  );
}

class BBox {
  const BBox(this.x, this.y, this.w, this.h);
  final double x, y, w, h;
  factory BBox.fromJson(Map<String, dynamic> j) =>
      BBox((j['x'] as num).toDouble(), (j['y'] as num).toDouble(), (j['w'] as num).toDouble(), (j['h'] as num).toDouble());
}

class Evidencia {
  const Evidencia({required this.paginaId, required this.paginaNumero, required this.trecho, this.bbox});
  final String paginaId;
  final int paginaNumero;
  final String trecho;
  final BBox? bbox;

  factory Evidencia.fromJson(Map<String, dynamic> j) => Evidencia(
    paginaId: j['paginaId'] as String,
    paginaNumero: j['paginaNumero'] as int,
    trecho: j['trecho'] as String,
    bbox: j['bbox'] == null ? null : BBox.fromJson(j['bbox'] as Map<String, dynamic>),
  );
}

class ItemLeitura {
  const ItemLeitura({
    required this.id,
    required this.camada,
    required this.rubrica,
    required this.titulo,
    this.texto,
    required this.localizado,
    this.referencia,
    required this.evidencias,
  });
  final String id;
  final Camada camada;
  final String rubrica;
  final String titulo;
  final String? texto;
  final bool localizado;
  final String? referencia;
  final List<Evidencia> evidencias;

  /// "Cláusula 9ª, p. 2" — origem citada em cada item (HU05).
  String? get origem {
    if (evidencias.isEmpty) return null;
    return [?referencia, 'p. ${evidencias.first.paginaNumero}'].join(', ');
  }

  factory ItemLeitura.fromJson(Map<String, dynamic> j) => ItemLeitura(
    id: j['id'] as String,
    camada: Camada.de(j['camada'] as String),
    rubrica: j['rubrica'] as String,
    titulo: j['titulo'] as String,
    texto: j['texto'] as String?,
    localizado: j['localizado'] as bool,
    referencia: j['referencia'] as String?,
    evidencias: (j['evidencias'] as List).map((e) => Evidencia.fromJson(e as Map<String, dynamic>)).toList(),
  );
}

class Aviso {
  const Aviso({required this.texto, this.reconhecidoEm, required this.exigeConsentimentoSaude});
  final String texto;
  final String? reconhecidoEm;
  final bool exigeConsentimentoSaude;
}

class PaginaInfo {
  const PaginaInfo({required this.id, required this.numero});
  final String id;
  final int numero;
}

class LeituraDetalhe {
  const LeituraDetalhe({
    required this.id,
    required this.documentoId,
    required this.titulo,
    required this.tipo,
    required this.canalOrigem,
    required this.status,
    required this.criadoEm,
    required this.totalPaginas,
    required this.paginas,
    required this.aviso,
    this.itens,
  });
  final String id;
  final String documentoId;
  final String titulo;
  final String tipo;
  final String canalOrigem;
  final String status;
  final DateTime criadoEm;
  final int totalPaginas;
  final List<PaginaInfo> paginas;
  final Aviso aviso;

  /// null enquanto o aviso não foi reconhecido (RN001).
  final List<ItemLeitura>? itens;

  bool get avisoReconhecido => aviso.reconhecidoEm != null;
  List<ItemLeitura> daCamada(Camada c) => (itens ?? const []).where((i) => i.camada == c).toList();

  factory LeituraDetalhe.fromJson(Map<String, dynamic> j) {
    final a = j['aviso'] as Map<String, dynamic>;
    return LeituraDetalhe(
      id: j['id'] as String,
      documentoId: j['documentoId'] as String,
      titulo: j['titulo'] as String,
      tipo: j['tipo'] as String,
      canalOrigem: j['canalOrigem'] as String,
      status: j['status'] as String,
      criadoEm: DateTime.parse(j['criadoEm'] as String),
      totalPaginas: j['totalPaginas'] as int,
      paginas: (j['paginas'] as List).map((p) => PaginaInfo(id: p['id'] as String, numero: p['numero'] as int)).toList(),
      aviso: Aviso(texto: a['texto'] as String, reconhecidoEm: a['reconhecidoEm'] as String?, exigeConsentimentoSaude: a['exigeConsentimentoSaude'] as bool),
      itens: (j['itens'] as List?)?.map((i) => ItemLeitura.fromJson(i as Map<String, dynamic>)).toList(),
    );
  }
}

class HistoricoItem {
  const HistoricoItem({
    required this.documentoId,
    this.leituraId,
    required this.titulo,
    this.tipo,
    required this.canalOrigem,
    required this.status,
    required this.criadoEm,
    required this.totalRiscos,
    required this.avisoPendente,
  });
  final String documentoId;
  final String? leituraId;
  final String titulo;
  final String? tipo;
  final String canalOrigem;
  final String status;
  final DateTime criadoEm;
  final int totalRiscos;
  final bool avisoPendente;

  factory HistoricoItem.fromJson(Map<String, dynamic> j) => HistoricoItem(
    documentoId: j['documentoId'] as String,
    leituraId: j['leituraId'] as String?,
    titulo: j['titulo'] as String,
    tipo: j['tipo'] as String?,
    canalOrigem: j['canalOrigem'] as String,
    status: j['status'] as String,
    criadoEm: DateTime.parse(j['criadoEm'] as String),
    totalRiscos: j['totalRiscos'] as int,
    avisoPendente: j['avisoPendente'] as bool,
  );
}

class ArquivoEnvio {
  const ArquivoEnvio({required this.nome, required this.bytes, required this.mime});
  final String nome;
  final List<int> bytes;
  final String mime;
}

/// Vocabulário de domínio — espelha packages/contracts/src/dominio.ts.
library;

enum Camada {
  importa('importa', 'O que importa'),
  risco('risco', 'O que é risco'),
  podeIgnorar('pode_ignorar', 'Pode ignorar');

  const Camada(this.codigo, this.nome);
  final String codigo;
  final String nome;

  static Camada de(String c) => values.firstWhere((e) => e.codigo == c, orElse: () => importa);
}

const tiposAtivos = ['contrato', 'bula', 'conta_consumo'];

const nomesTipo = {'contrato': 'Contrato', 'bula': 'Bula de medicamento', 'conta_consumo': 'Conta de consumo', 'holerite': 'Holerite', 'edital': 'Edital'};

const descricaoTipo = {'contrato': 'locação, adesão de serviço', 'bula': 'bula de medicamento', 'conta_consumo': 'energia, água, telefone/internet'};

const siglaTipo = {'contrato': 'CTR', 'bula': 'BULA', 'conta_consumo': 'CONTA'};

/// Limites de envio (HU01: até 30 páginas; HU02: até 20 MB).
const maxPaginas = 30;
const maxBytes = 20 * 1024 * 1024;

const statusEmAndamento = ['recebido', 'extraindo'];

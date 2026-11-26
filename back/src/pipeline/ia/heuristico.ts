import { NOMES_TIPO, RUBRICAS, type Camada } from '../../contracts/index.js';
import { melhorPorMarcadores } from '../marcadores.js';
import { normalizar, truncar } from '../texto.js';
import { CAMADA_DA_RUBRICA } from './regras.js';
import type { LinhaParaIa, ProvedorIa, SaidaClassificacao, SaidaLeitura, TipoAtivo } from './tipos.js';

/**
 * Provedor local e determinístico, sem chamada externa.
 * Serve para desenvolvimento sem chave do Gemini, demonstrações offline e testes.
 * Cada item cita a linha exata de onde saiu, então passa pela mesma validação do Gemini.
 */
const PADROES: Record<TipoAtivo, Record<string, RegExp>> = {
  contrato: {
    valor: /\b(valor|aluguel mensal|preco|mensalidade)\b.*(r\$|\d)/,
    prazo: /\b(prazo|vigencia)\b/,
    multa: /\bmulta\b/,
    reajuste: /\breajust/,
    garantias: /\b(fiador|caucao|garantia|seguro fianca)\b/,
    rescisao: /\b(rescisao|rescindir|rescindid)/,
    foro: /\bforo\b/,
  },
  bula: {
    indicacao: /\b(indicad[oa]|para que serve|indicacao|indicacoes)\b/,
    posologia: /\b(posologia|como devo usar|tomar \d|dose|via oral)\b/,
    contraindicacoes: /\b(contraindica|nao deve ser usado|nao use)\b/,
    sinais_alerta: /\b(procure (atendimento|seu medico|o medico)|procurar atendimento|socorro medico|pronto[- ]socorro|imediatamente)\b/,
    reacoes_adversas: /\b(reac(ao|oes) adversa|efeitos? colatera)/,
  },
  conta_consumo: {
    total_pagar: /\b(total a pagar|valor a pagar|total da fatura)\b/,
    vencimento: /\bvencimento\b/,
    consumo: /\b(consumo|kwh|m3)\b.*\d/,
    tributos: /\b(icms|pis|cofins|ilumin|tributo)/,
    multa_juros: /\b(multa|juros|mora)\b/,
    servicos_adicionais: /\b(seguro|servico adicional|assinatura|doacao|clube)\b/,
  },
};

const PODE_IGNORAR: Record<TipoAtivo, RegExp> = {
  contrato: /\b(testemunhas?|assinatura|qualificacao|portador do rg|inscrito no cpf|estado civil)\b/,
  bula: /\b(farmacocinetica|farmacodinamica|propriedades farmacologicas|caracteristicas farmacologicas|estudos clinicos|resultados de eficacia|dizeres legais|registro ms)\b/,
  conta_consumo: /\b(historico de consumo|ouvidoria|mensagem|medidor|bandeira tarifaria|sac|central de atendimento)\b/,
};

function referenciaProxima(linhas: LinhaParaIa[], i: number): string | null {
  for (let k = i; k >= Math.max(0, i - 6); k--) {
    const m = linhas[k]!.texto.match(/cl[áa]usula\s+(\d+[ªºa]?|[a-zç]+)/i);
    if (m) return `Cláusula ${m[1]}`;
  }
  return null;
}

const ehCabecalho = (t: string) => /[?:]\s*$/.test(t.trim()) || t.trim().length <= 15;

/** Tira prefixos ("Cláusula 9ª —", "TOTAL A PAGAR:") para o título ficar curto e sem repetir o rótulo. */
function resumoLinha(t: string): string {
  let r = t.replace(/^\s*cl[áa]usula\s+\S+\s*[—–-]\s*/i, '').trim();
  const m = r.match(/^([^:]{2,45}):\s*(.+)$/);
  if (m) r = m[2]!;
  return truncar(r.charAt(0).toUpperCase() + r.slice(1), 90);
}

function tituloDocumento(tipo: TipoAtivo, linhas: LinhaParaIa[]): string {
  const textoTodo = normalizar(linhas.map((l) => l.texto).join(' '));
  if (tipo === 'conta_consumo') {
    const servico = /\bkwh\b|energia/.test(textoTodo)
      ? 'energia'
      : /\bm3\b|agua|saneamento/.test(textoTodo)
        ? 'água'
        : /internet|telefon|banda larga/.test(textoTodo)
          ? 'telefone/internet'
          : null;
    return servico ? `Conta de ${servico}` : NOMES_TIPO.conta_consumo;
  }
  if (tipo === 'bula' && linhas[0]) {
    const nome = linhas[0].texto.split(/\s[—–-]\s|,/)[0]!.trim().toLowerCase();
    return truncar(`Bula — ${nome.charAt(0).toUpperCase()}${nome.slice(1)}`, 120);
  }
  const destaque = linhas.find((l) => {
    const t = l.texto.trim();
    return t.length >= 8 && t.length <= 90 && t === t.toUpperCase() && /[A-ZÀ-Ú]{4}/.test(t);
  });
  if (destaque) {
    const t = destaque.texto.trim().toLowerCase();
    return truncar(t.charAt(0).toUpperCase() + t.slice(1), 120);
  }
  return NOMES_TIPO[tipo];
}

export class ProvedorHeuristico implements ProvedorIa {
  readonly modelo = 'heuristico-local-1.0';

  async classificar(linhas: LinhaParaIa[]): Promise<SaidaClassificacao> {
    const { tipo } = melhorPorMarcadores(linhas.map((l) => l.texto).join('\n'));
    return { tipo: tipo ?? 'outro' };
  }

  async ler(tipo: TipoAtivo, linhas: LinhaParaIa[]): Promise<SaidaLeitura> {
    const itens: SaidaLeitura['itens'] = [];
    const normalizadas = linhas.map((l) => normalizar(l.texto));
    const usadas = new Set<number>();

    for (const [rubrica, re] of Object.entries(PADROES[tipo])) {
      const camada: Camada = CAMADA_DA_RUBRICA[tipo][rubrica] ?? 'importa';
      const rotulo = (RUBRICAS[tipo] as Record<string, string>)[rubrica] ?? rubrica;
      const i = normalizadas.findIndex((t, idx) => !usadas.has(idx) && re.test(t));
      if (i < 0) {
        itens.push({ camada, rubrica, titulo: rotulo, texto: null, referencia: null, localizado: false, evidencias: [] });
        continue;
      }
      usadas.add(i);
      const linha = linhas[i]!;
      const evid = [{ linha: linha.id, trecho: linha.texto }];
      let conteudo = linha.texto;
      const prox = linhas[i + 1];
      // Linha que é só um título de seção ("COMO DEVO USAR?", "Vencimento:") leva o conteúdo da linha seguinte.
      if (prox && ehCabecalho(linha.texto)) {
        usadas.add(i + 1);
        evid.push({ linha: prox.id, trecho: prox.texto });
        conteudo = prox.texto;
      }
      const prefixo = tipo === 'bula' ? 'A bula informa: ' : '';
      const texto = ehCabecalho(linha.texto) ? conteudo : linha.texto;
      itens.push({
        camada,
        rubrica,
        titulo: truncar(`${rotulo}: ${resumoLinha(conteudo)}`, 150),
        texto: truncar(prefixo + texto, 600),
        referencia: tipo === 'contrato' ? referenciaProxima(linhas, i) : null,
        localizado: true,
        evidencias: evid,
      });
    }

    const ignoraveis = linhas.filter((_, idx) => !usadas.has(idx) && PODE_IGNORAR[tipo].test(normalizadas[idx]!)).slice(0, 3);
    if (ignoraveis.length) {
      itens.push({
        camada: 'pode_ignorar',
        rubrica: 'material_acessorio',
        titulo:
          tipo === 'bula'
            ? 'Informações técnicas para profissionais de saúde'
            : tipo === 'conta_consumo'
              ? 'Histórico, dados do medidor e mensagens institucionais'
              : 'Qualificação das partes, assinaturas e testemunhas',
        texto: 'Útil depois, mas não muda a decisão na primeira leitura.',
        referencia: null,
        localizado: true,
        evidencias: ignoraveis.map((l) => ({ linha: l.id, trecho: l.texto })),
      });
    }

    return { titulo: tituloDocumento(tipo, linhas), itens };
  }
}

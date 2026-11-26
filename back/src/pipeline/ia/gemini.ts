import { z } from 'zod';
import { RUBRICAS } from '../../contracts/index.js';
import { CAMADA_DA_RUBRICA, ORIENTACAO_TIPO } from './regras.js';
import {
  FalhaIa,
  saidaClassificacaoSchema,
  saidaLeituraSchema,
  type LinhaParaIa,
  type ProvedorIa,
  type SaidaClassificacao,
  type SaidaLeitura,
  type TipoAtivo,
} from './tipos.js';

const formatarLinhas = (linhas: LinhaParaIa[]) => linhas.map((l) => `[${l.id}] ${l.texto}`).join('\n');

const REGRAS_GERAIS = `Você é o motor de leitura assistida do Letra Miúda.
Regras invioláveis:
1. Use SOMENTE o conteúdo do documento fornecido. Não invente fatos, valores, prazos, cláusulas ou doses.
2. Todo item localizado das camadas "importa" e "risco" precisa de ao menos uma evidência com o id da linha (ex.: "p2:l14") e o trecho LITERAL copiado daquela linha.
3. Se uma rubrica obrigatória não aparecer no documento, devolva o item com "localizado": false, sem evidências e "texto": null.
4. Escreva "titulo" e "texto" em português simples, para pessoa leiga, frases curtas.
5. Não dê conselhos profissionais (jurídicos, médicos, contábeis) nem ordens. Apenas explique o que o documento diz.
6. "pode_ignorar" só hierarquiza a primeira leitura: não apaga conteúdo.`;

export class ProvedorGemini implements ProvedorIa {
  private clientePromise: Promise<import('@google/genai').GoogleGenAI>;

  constructor(
    apiKey: string,
    readonly modelo: string,
  ) {
    this.clientePromise = import('@google/genai').then((m) => new m.GoogleGenAI({ apiKey }));
  }

  private async gerar<T extends z.ZodType>(schema: T, sistema: string, conteudo: string): Promise<z.infer<T>> {
    const ai = await this.clientePromise;
    let bruto: string | undefined;
    try {
      const r = await ai.models.generateContent({
        model: this.modelo,
        contents: conteudo,
        config: {
          systemInstruction: sistema,
          temperature: 0,
          responseMimeType: 'application/json',
          responseJsonSchema: z.toJSONSchema(schema, { target: 'draft-7' }),
        },
      });
      bruto = r.text;
    } catch (err) {
      throw new FalhaIa('O serviço de IA não respondeu.', { cause: err });
    }
    if (!bruto) throw new FalhaIa('O serviço de IA devolveu uma resposta vazia.');
    let json: unknown;
    try {
      json = JSON.parse(bruto);
    } catch (err) {
      throw new FalhaIa('A resposta da IA não é JSON válido.', { cause: err });
    }
    const v = schema.safeParse(json);
    if (!v.success) throw new FalhaIa('A resposta da IA não segue o esquema fixo.', { cause: v.error });
    return v.data;
  }

  classificar(linhas: LinhaParaIa[]): Promise<SaidaClassificacao> {
    const amostra = linhas.slice(0, 120);
    return this.gerar(
      saidaClassificacaoSchema,
      `Classifique o documento em: contrato, bula, conta_consumo (energia, água, telefone/internet), holerite, edital ou outro.
Responda "outro" se não for nenhum deles ou se não houver texto documental.`,
      formatarLinhas(amostra),
    );
  }

  ler(tipo: TipoAtivo, linhas: LinhaParaIa[]): Promise<SaidaLeitura> {
    const rubricas = Object.entries(RUBRICAS[tipo])
      .map(([codigo, rotulo]) => `- ${codigo} (${rotulo}) → camada padrão "${CAMADA_DA_RUBRICA[tipo][codigo]}"`)
      .join('\n');
    const sistema = `${REGRAS_GERAIS}

Tipo confirmado pelo usuário: ${tipo}. Use exclusivamente o esquema deste tipo.
${ORIENTACAO_TIPO[tipo]}

Rubricas obrigatórias (use o código em "rubrica"):
${rubricas}
Outros itens relevantes podem usar rubrica "outro". Gere também um "titulo" curto para o documento (ex.: "Contrato de locação residencial", "Conta de energia — set/2026").`;
    return this.gerar(saidaLeituraSchema, sistema, formatarLinhas(linhas));
  }
}

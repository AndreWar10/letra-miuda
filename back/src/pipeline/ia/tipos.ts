import { z } from 'zod';
import { CAMADAS } from '../../contracts/index.js';

export type TipoAtivo = 'contrato' | 'bula' | 'conta_consumo';

export interface LinhaParaIa {
  id: string;
  texto: string;
}

export const saidaClassificacaoSchema = z.object({
  tipo: z.enum(['contrato', 'bula', 'conta_consumo', 'holerite', 'edital', 'outro']),
});
export type SaidaClassificacao = z.infer<typeof saidaClassificacaoSchema>;

/** Esquema fixo de saída do modelo (RNF005 / RN009). Validado com Zod antes de qualquer uso. */
export const saidaLeituraSchema = z.object({
  titulo: z.string().max(160),
  itens: z
    .array(
      z.object({
        camada: z.enum(CAMADAS),
        rubrica: z.string().max(60),
        titulo: z.string().max(160),
        texto: z.string().max(1200).nullable(),
        referencia: z.string().max(80).nullable(),
        localizado: z.boolean(),
        evidencias: z
          .array(z.object({ linha: z.string().max(20), trecho: z.string().max(1200) }))
          .max(5),
      }),
    )
    .max(60),
});
export type SaidaLeitura = z.infer<typeof saidaLeituraSchema>;

/** Serviço de IA (ator secundário). Não inicia casos de uso; só classifica e preenche o esquema. */
export interface ProvedorIa {
  readonly modelo: string;
  classificar(linhas: LinhaParaIa[]): Promise<SaidaClassificacao>;
  ler(tipo: TipoAtivo, linhas: LinhaParaIa[]): Promise<SaidaLeitura>;
}

export class FalhaIa extends Error {
  constructor(mensagem: string, options?: { cause?: unknown }) {
    super(mensagem, options);
    this.name = 'FalhaIa';
  }
}

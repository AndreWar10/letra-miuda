import PDFDocument from 'pdfkit';

/** Textos fictícios (sem dados reais) usados em testes e no gerador de exemplos. */
export const TEXTOS = {
  contrato: [
    [
      'CONTRATO DE LOCAÇÃO RESIDENCIAL',
      'LOCADOR: João Exemplo, inscrito no CPF 000.000.000-00.',
      'LOCATÁRIO: Ana Fictícia, portador do RG 00.000.000-0.',
      'Cláusula 1ª — O imóvel situado na Rua das Flores, 100, destina-se a uso residencial.',
      'Cláusula 2ª — O prazo de vigência da locação é de 30 meses, a contar de 01/11/2026.',
      'Cláusula 3ª — O valor do aluguel mensal é de R$ 1.800,00, pago até o dia 5 de cada mês.',
      'Cláusula 7ª — O aluguel será reajustado a cada 12 meses pelo índice IGP-M.',
      'Página 1 de 2',
    ],
    [
      'Cláusula 9ª — A devolução do imóvel antes do término do prazo sujeitará o LOCATÁRIO',
      'ao pagamento de multa equivalente a 3 (três) aluguéis vigentes à época da infração.',
      'Cláusula 10ª — Como garantia, o LOCATÁRIO apresenta fiador e caução de 3 aluguéis.',
      'Cláusula 11ª — A rescisão por infração contratual independe de notificação.',
      'Cláusula 12ª — Fica eleito o foro da comarca de Franca/SP.',
      'Testemunhas: ____________________   ____________________',
      'Página 2 de 2',
    ],
  ],
  bula: [
    [
      'LOSARTANA POTÁSSICA — comprimidos revestidos de 50 mg',
      'Medicamento genérico. USO ORAL. USO ADULTO.',
      'PARA QUE ESTE MEDICAMENTO É INDICADO?',
      'Este medicamento é indicado para o tratamento da hipertensão arterial.',
      'QUANDO NÃO DEVO USAR ESTE MEDICAMENTO?',
      'Este medicamento é contraindicado durante a gravidez.',
      'COMO DEVO USAR ESTE MEDICAMENTO?',
      'A posologia usual é de 1 comprimido de 50 mg uma vez ao dia, via oral.',
      'QUAIS OS MALES QUE ESTE MEDICAMENTO PODE ME CAUSAR?',
      'Reações adversas comuns: tontura e cansaço.',
      'Em caso de inchaço no rosto ou dificuldade para respirar, procure atendimento médico imediatamente.',
      'CARACTERÍSTICAS FARMACOLÓGICAS: farmacocinética com pico plasmático em 1 hora.',
    ],
  ],
  conta_consumo: [
    [
      'DISTRIBUIDORA DE ENERGIA EXEMPLO S.A.',
      'Nota fiscal / Conta de energia elétrica — referência 09/2026',
      'Consumo do mês: 214 kWh = R$ 198,10',
      'ICMS, PIS/COFINS e iluminação pública: R$ 63,95',
      'Seguro Residencial (serviço adicional): R$ 12,90',
      'Multa e juros da fatura anterior: R$ 12,48',
      'TOTAL A PAGAR: R$ 287,43',
      'Vencimento: 15/10/2026',
      'Histórico de consumo dos últimos 12 meses e mensagens da distribuidora.',
    ],
  ],
  holerite: [
    [
      'DEMONSTRATIVO DE PAGAMENTO — HOLERITE',
      'Empresa Exemplo Ltda. Competência 09/2026',
      'Proventos: Salário base R$ 3.000,00',
      'Descontos: INSS R$ 270,00   IRRF R$ 45,00',
      'FGTS do mês: R$ 240,00',
      'Líquido a receber: R$ 2.685,00',
    ],
  ],
} as const;

export function gerarPdf(paginas: readonly (readonly string[])[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 60, autoFirstPage: false });
    const partes: Buffer[] = [];
    doc.on('data', (c: Buffer) => partes.push(c));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    for (const linhas of paginas) {
      doc.addPage();
      doc.font('Helvetica').fontSize(11);
      for (const l of linhas) doc.text(l, { width: 470 }).moveDown(0.6);
    }
    doc.end();
  });
}

/** PNG 1x1 válido (cabeçalho correto) para testes de upload de imagem. */
export const PNG_MINIMO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

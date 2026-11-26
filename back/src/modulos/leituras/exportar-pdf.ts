import PDFDocument from 'pdfkit';
import { CAMADAS, NOMES_CAMADA, NOMES_TIPO, type LeituraDetalhe } from '../../contracts/index.js';

const COR: Record<string, string> = { importa: '#1d4ed8', risco: '#b91c1c', pode_ignorar: '#6b7280' };

/**
 * HU11 — exporta a leitura: três camadas, trechos-fonte e aviso de limite profissional.
 * O documento original NÃO é incluído.
 */
export function gerarPdfLeitura(l: LeituraDetalhe): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: l.titulo, Producer: 'Letra Miúda' } });
    const partes: Buffer[] = [];
    doc.on('data', (c: Buffer) => partes.push(c));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(20).fillColor('#111827').text('Letra Miúda');
    doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor('#6b7280').text(`${NOMES_TIPO[l.tipo]} · leitura assistida`);
    doc.moveDown(0.8).font('Helvetica-Bold').fontSize(16).fillColor('#111827').text(l.titulo);
    doc
      .moveDown(0.2)
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#6b7280')
      .text(`Enviado em ${new Date(l.criadoEm).toLocaleDateString('pt-BR')} · ${l.totalPaginas} página(s) · canal: ${l.canalOrigem === 'app' ? 'aplicativo' : 'site'}`);

    doc.moveDown(0.8);
    const yAviso = doc.y;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#78350f').text('Aviso importante', 60, yAviso + 8, { width: 475 });
    doc.font('Helvetica').fontSize(9).text(l.aviso.texto, { width: 475 });
    const hAviso = doc.y - yAviso + 8;
    doc.save().rect(50, yAviso, 495, hAviso).lineWidth(1).strokeColor('#f59e0b').stroke().restore();
    doc.x = 50;
    doc.y = yAviso + hAviso + 12;

    for (const camada of CAMADAS) {
      const itens = (l.itens ?? []).filter((i) => i.camada === camada);
      if (!itens.length) continue;
      doc.moveDown(0.6).font('Helvetica-Bold').fontSize(13).fillColor(COR[camada]!).text(NOMES_CAMADA[camada]);
      doc.moveDown(0.3);
      for (const item of itens) {
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#111827').text(item.titulo);
        if (item.texto) doc.font('Helvetica').fontSize(9.5).fillColor('#374151').text(item.texto);
        for (const ev of item.evidencias) {
          const ref = [item.referencia, `p. ${ev.paginaNumero}`].filter(Boolean).join(' · ');
          doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#4b5563').text(`“${ev.trecho}” (${ref})`, { indent: 12 });
        }
        doc.moveDown(0.5);
      }
    }

    doc
      .moveDown(1)
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#9ca3af')
      .text('Confira sempre no documento original. Em caso de dúvida, procure um profissional habilitado.', { align: 'center' });
    doc.end();
  });
}

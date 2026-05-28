import jsPDF from 'jspdf';
import type { TradeDocumentAnalysis } from './analysisService';

export async function generatePdfReport(
  title: string,
  analysis: TradeDocumentAnalysis
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - 2 * margin;
  let y = margin;

  const addPage = () => {
    pdf.addPage();
    y = margin;
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - margin) addPage();
  };

  pdf.setFontSize(20);
  pdf.setTextColor(31, 41, 55);
  const titleLines = pdf.splitTextToSize(title, contentWidth);
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 8 + 4;

  pdf.setFontSize(10);
  pdf.setTextColor(107, 114, 128);
  pdf.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
  y += 10;

  pdf.setFontSize(12);
  pdf.setTextColor(31, 41, 55);
  pdf.text('Summary', margin, y);
  y += 6;
  pdf.setFontSize(10);
  pdf.setTextColor(55, 65, 81);
  const summaryLines = pdf.splitTextToSize(analysis.summary, contentWidth);
  pdf.text(summaryLines, margin, y);
  y += summaryLines.length * 5 + 8;

  if (analysis.discrepancies.length > 0) {
    checkPageBreak(20);
    pdf.setFontSize(14);
    pdf.setTextColor(31, 41, 55);
    pdf.text(`Discrepancies (${analysis.discrepancies.length})`, margin, y);
    y += 7;

    for (const d of analysis.discrepancies) {
      checkPageBreak(20);
      const color = d.severity === 'critical' ? [220, 38, 38] :
                    d.severity === 'warning' ? [217, 119, 6] : [37, 99, 235];
      pdf.setTextColor(color[0], color[1], color[2]);
      pdf.setFontSize(10);
      pdf.text(`[${d.severity.toUpperCase()}] ${d.type.replace(/_/g, ' ').toUpperCase()}`, margin, y);
      y += 5;
      pdf.setTextColor(55, 65, 81);
      const lines = pdf.splitTextToSize(d.description, contentWidth - 5);
      pdf.text(lines, margin + 3, y);
      y += lines.length * 5 + 4;
    }
    y += 4;
  }

  if (analysis.missing_documents.length > 0) {
    checkPageBreak(20);
    pdf.setFontSize(14);
    pdf.setTextColor(31, 41, 55);
    pdf.text('Missing Documents', margin, y);
    y += 7;
    pdf.setFontSize(10);
    pdf.setTextColor(55, 65, 81);
    for (const doc of analysis.missing_documents) {
      checkPageBreak(8);
      pdf.text(`• ${doc}`, margin + 3, y);
      y += 6;
    }
    y += 4;
  }

  if (analysis.company_form_autofill &&
      Object.values(analysis.company_form_autofill).some(v => v)) {
    checkPageBreak(20);
    pdf.setFontSize(14);
    pdf.setTextColor(31, 41, 55);
    pdf.text('Form Autofill Data', margin, y);
    y += 7;
    pdf.setFontSize(10);
    for (const [key, value] of Object.entries(analysis.company_form_autofill)) {
      if (!value) continue;
      checkPageBreak(10);
      pdf.setTextColor(107, 114, 128);
      pdf.text(`${key.replace(/_/g, ' ').toUpperCase()}:`, margin, y);
      pdf.setTextColor(31, 41, 55);
      // Split long values so they don't overflow the right margin
      const valLines = pdf.splitTextToSize(value, contentWidth - 58);
      pdf.text(valLines, margin + 55, y);
      y += valLines.length * 5 + 2;
    }
  }

  const filename = `LC_Analysis_${Date.now()}.pdf`;
  pdf.save(filename);
}

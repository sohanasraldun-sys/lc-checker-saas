import * as pdfjsLib from 'pdfjs-dist';

// In production (Vite build) import.meta.url resolves correctly relative to
// the bundled chunk. In dev the Vite dev server also handles it fine.
// Using a try/catch prevents a white-screen crash if the worker asset is
// missing (e.g. an incomplete build).
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
} catch {
  // Fallback: let pdfjs use its built-in fake-worker (slower but won't crash)
  pdfjsLib.GlobalWorkerOptions.workerSrc = '';
}

// ─── Document Type Detection ──────────────────────────────────────────────────

export type DocumentType =
  | 'letter_of_credit'
  | 'proforma_invoice'
  | 'commercial_invoice'
  | 'bill_of_lading'
  | 'packing_list'
  | 'certificate_of_origin'
  | 'unknown';

/**
 * Classify a trade document from its text content and filename.
 * Order matters: more specific patterns are tested first.
 */
export function detectDocumentType(content: string, filename: string): DocumentType {
  const head = content.slice(0, 2000); // look at first 2 000 chars for the title/header
  const name = filename.toLowerCase();

  // ── Letter of Credit (SWIFT MT700, documentary credit headers)
  if (
    /documentary\s*credit|irrevocable\s*(?:letter\s*of\s*credit|l\/c)|letter\s*of\s*credit\s*no|credit\s*no[.:\s]|mt\s*700|:20:|f20\s*:/i.test(head) ||
    /\blc\b|letter.?of.?credit/i.test(name)
  ) return 'letter_of_credit';

  // ── Proforma Invoice (must come BEFORE commercial invoice check)
  if (
    /proforma\s*invoice|pro.?forma/i.test(head) ||
    /proforma|p\.?i\b/i.test(name)
  ) return 'proforma_invoice';

  // ── Commercial Invoice
  if (
    /commercial\s*invoice/i.test(head) ||
    /invoice/i.test(name)
  ) return 'commercial_invoice';

  // ── Bill of Lading
  if (
    /bill\s*of\s*lading|shipped\s*on\s*board|ocean\s*bill|b\/l\s*no|master\s*bill\s*of|carrier.?s?\s*bill/i.test(head) ||
    /lading|\bbol\b/i.test(name)
  ) return 'bill_of_lading';

  // ── Packing List
  if (
    /packing\s*list/i.test(head) ||
    /pack/i.test(name)
  ) return 'packing_list';

  // ── Certificate of Origin
  if (
    /certificate\s*of\s*origin|country\s*of\s*origin/i.test(head) ||
    /origin|\bcoo\b/i.test(name)
  ) return 'certificate_of_origin';

  return 'unknown';
}

export async function extractTextFromPdf(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  // Cap at 50 pages to prevent memory exhaustion on large PDFs.
  // Trade documents are never longer than a few pages in practice.
  const MAX_PAGES = 50;
  const pageCount = Math.min(pdf.numPages, MAX_PAGES);
  let fullText = '';

  for (let i = 1; i <= pageCount; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item: unknown) => {
        if (typeof item === 'object' && item !== null && 'str' in item) {
          return String((item as { str: string }).str);
        }
        return '';
      })
      .join(' ');
    fullText += pageText + '\n';
    // Release page resources to avoid accumulating memory across pages
    page.cleanup();
  }

  return fullText.trim();
}

export async function extractTextFromDocx(file: File): Promise<string> {
  const mammoth = (await import('mammoth')).default;
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value.trim();
}

export async function extractText(file: File): Promise<string> {
  const fileType = file.type;

  if (fileType === 'application/pdf') {
    return extractTextFromPdf(file);
  }

  if (
    fileType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    file.name.endsWith('.docx')
  ) {
    return extractTextFromDocx(file);
  }

  // Plain text files (.txt) — read directly
  if (fileType === 'text/plain' || file.name.endsWith('.txt')) {
    return file.text();
  }

  throw new Error(`Unsupported file type: ${fileType || 'unknown'}`);
}

export function mockExtractText(file: File): string {
  const name = file.name.toLowerCase();

  if (name.includes('lc') || name.includes('letter') || name.includes('credit')) {
    return `IRREVOCABLE DOCUMENTARY CREDIT
Letter of Credit No: LC-2024-001234
Issue Date: 15 January 2024
Expiry Date: 30 June 2024
Applicant: ABC Trading Company Ltd, 123 Business Park, Singapore 123456
Beneficiary: XYZ Export Corporation, 456 Industrial Zone, Shanghai, China 200000
Currency: USD
Amount: USD 250,000.00
Latest Shipment Date: 15 June 2024
Port of Loading: Shanghai, China
Port of Discharge: Singapore
Goods Description: Electronic Components as per Proforma Invoice No. PI-2024-001
Quantity: 1000 units
Unit Price: USD 250.00 per unit
Required Documents: Commercial Invoice (3 originals), Packing List (2 copies), Full Set Clean on Board Ocean Bill of Lading, Certificate of Origin`;
  }

  if (name.includes('invoice')) {
    return `COMMERCIAL INVOICE
Invoice No: INV-2024-5678
Invoice Date: 20 May 2024
Seller: XYZ Export Corporation, 456 Industrial Zone, Shanghai, China 200000
Buyer: ABC Trading Company Ltd, 123 Business Park, Singapore 123456
LC Reference: LC-2024-001234
Currency: USD
Goods: Electronic Components
Quantity: 1000 units
Unit Price: USD 250.00
Total Amount: USD 250,000.00
Incoterms: CIF Singapore
Payment Terms: Letter of Credit`;
  }

  if (name.includes('packing') || name.includes('pack')) {
    return `PACKING LIST
Packing List No: PL-2024-5678
Date: 20 May 2024
Shipper: XYZ Export Corporation
Consignee: ABC Trading Company Ltd
LC Reference: LC-2024-001234
Total Packages: 50 cartons
Total Gross Weight: 500 kg
Total Net Weight: 450 kg
Goods: Electronic Components - 1000 units
Carton Dimensions: 60cm x 40cm x 30cm`;
  }

  if (name.includes('bol') || name.includes('lading') || name.includes('bill')) {
    return `BILL OF LADING
B/L No: BL-2024-9012
Issue Date: 22 May 2024
Shipper: XYZ Export Corporation, Shanghai, China
Consignee: To Order of ABC Trading Company Ltd
Notify Party: ABC Trading Company Ltd, Singapore
Vessel Name: MV Pacific Star
Voyage No: PS-2024-18
Port of Loading: Shanghai, China
Port of Discharge: Singapore
Shipment Date: 21 May 2024
Goods: Electronic Components
Quantity: 1000 units / 50 cartons
Gross Weight: 500 kg
Freight: Prepaid
Clean on Board`;
  }

  if (name.includes('origin') || name.includes('coo') || name.includes('certificate')) {
    return `CERTIFICATE OF ORIGIN
Certificate No: CO-2024-3456
Issue Date: 20 May 2024
Exporter: XYZ Export Corporation, Shanghai, China
Importer: ABC Trading Company Ltd, Singapore
Country of Origin: China
Goods Description: Electronic Components
Quantity: 1000 units
Issued by: China Council for the Promotion of International Trade`;
  }

  return `TRADE DOCUMENT - ${file.name}
Document processed on: ${new Date().toLocaleDateString()}
File size: ${(file.size / 1024).toFixed(1)} KB
[MOCK CONTENT - Real extraction was not available for this file type]
This document appears to be a trade finance document.
Reference number: TRD-${Date.now().toString().slice(-6)}
Date: ${new Date().toLocaleDateString()}
Parties: Applicant and Beneficiary as per Letter of Credit
Amount: As per LC terms
Currency: USD`;
}

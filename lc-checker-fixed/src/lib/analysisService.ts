import { detectDocumentType } from './extractText';

// ─── Types ────────────────────────────────────────────────────────────────────
// These interfaces are consumed by AnalysisModal, GenerateFormModal,
// GenerateDocModal, docGenerator.ts and pdfExport.ts.
// SHAPE IS FROZEN — do not change field names or nesting.

export interface ExtractedFields {
  letter_of_credit?: {
    lc_number?: string;
    issue_date?: string;
    expiry_date?: string;
    applicant?: string;
    beneficiary?: string;
    currency?: string;
    amount?: string;
    latest_shipment_date?: string;
    port_of_loading?: string;
    port_of_discharge?: string;
    goods_description?: string;
    quantity?: string;
    unit_price?: string;
    // enhanced fields (additive — safe to add)
    incoterms?: string;
    payment_terms?: string;
    presentation_days?: string;
    partial_shipment?: string;
    transhipment?: string;
  };
  commercial_invoice?: {
    invoice_number?: string;
    invoice_date?: string;
    seller?: string;
    buyer?: string;
    currency?: string;
    total_amount?: string;
    goods_description?: string;
    quantity?: string;
    unit_price?: string;
    // enhanced
    incoterms?: string;
    payment_terms?: string;
  };
  packing_list?: {
    packing_list_number?: string;
    date?: string;
    total_packages?: string;
    total_gross_weight?: string;
    total_net_weight?: string;
    goods_description?: string;
  };
  bill_of_lading?: {
    bl_number?: string;
    issue_date?: string;
    shipper?: string;
    consignee?: string;
    notify_party?: string;
    vessel_name?: string;
    voyage_number?: string;
    port_of_loading?: string;
    port_of_discharge?: string;
    shipment_date?: string;
    goods_description?: string;
    freight_terms?: string;
    total_packages?: string;
    gross_weight?: string;
    // All containers extracted from B/L (additive — safe)
    containers?: Array<{ container_no: string; seal_no?: string; type?: string }>;
  };
  certificate_of_origin?: {
    certificate_number?: string;
    issue_date?: string;
    exporter?: string;
    country_of_origin?: string;
    goods_description?: string;
  };
  proforma_invoice?: {
    invoice_number?: string;
    invoice_date?: string;
    seller?: string;
    buyer?: string;
    currency?: string;
    total_amount?: string;
    goods_description?: string;
    quantity?: string;
    unit_price?: string;
    incoterms?: string;
  };
}

export interface FieldConfidence {
  field: string;
  value: string;
  confidence: number;   // 0-1
  source: string;       // document type it came from
}

export interface Match {
  field: string;
  lc_value: string;
  document_type: string;
  document_value: string;
  status: 'match' | 'mismatch' | 'missing';
}

export interface Discrepancy {
  type: string;
  severity: 'critical' | 'warning' | 'info';
  description: string;
  lc_reference?: string;
  document_reference?: string;
  ucp_rule?: string;     // additive — new field, won't break existing consumers
}

export interface CompanyFormAutofill {
  applicant_name?: string;
  applicant_address?: string;
  beneficiary_name?: string;
  beneficiary_address?: string;
  lc_number?: string;
  lc_amount?: string;
  lc_currency?: string;
  latest_shipment_date?: string;
  port_of_loading?: string;
  port_of_discharge?: string;
  goods_description?: string;
}

export interface TradeDocumentAnalysis {
  extracted_fields: ExtractedFields;
  field_confidence?: FieldConfidence[];  // additive
  matches: Match[];
  discrepancies: Discrepancy[];
  missing_documents: string[];
  company_form_autofill: CompanyFormAutofill;
  summary: string;
  ai_powered?: boolean;                 // additive — lets UI show AI badge
  analysis_source?: 'ai' | 'local';    // additive
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extractField(content: string, patterns: string[]): string | undefined {
  for (const pattern of patterns) {
    const regex = new RegExp(pattern + '[:\\s]+([^\\n\\r]{1,120})', 'i');
    const match = content.match(regex);
    if (match) {
      let val = match[1]
        .replace(/^[#"'`*\s]+/, '')       // strip leading symbols/quotes
        .replace(/[,;]\s*$/, '')          // strip trailing comma/semicolon
        .replace(/\s+/g, ' ')
        .trim();
      // Stop at double-space or tab — indicates start of next field in same line
      const stopIdx = val.search(/\s{2,}|\t/);
      if (stopIdx > 0) val = val.slice(0, stopIdx).trim();
      // Discard if still looks like noise (only symbols, too short, or too long)
      if (val.length > 1 && val.length < 120 && /[A-Za-z0-9]/.test(val)) return val;
    }
  }
  return undefined;
}

// Improved: handles multi-word values and common OCR noise
function extractAmount(content: string): string | undefined {
  // Try "USD 250,000.00" or "Amount: USD 250,000" or "Total: 250,000.00 USD"
  const patterns = [
    /(?:amount|credit amount|total amount|invoice amount|total)[:\s]+([A-Z]{3}[\s,\d.]+(?:\d{2}))/i,
    /([A-Z]{3})\s+([\d,]+\.?\d*)/,
    /([\d,]+\.?\d*)\s+([A-Z]{3})/,
  ];
  for (const p of patterns) {
    const m = content.match(p);
    if (m) return m[0].trim().replace(/\s+/g, ' ');
  }
  return undefined;
}

function normalisePort(s: string): string {
  return s.toLowerCase().trim().replace(/[,\s]+/g, ' ').split(' ').slice(0, 3).join(' ');
}

function portsMatch(a: string, b: string): boolean {
  const na = normalisePort(a);
  const nb = normalisePort(b);
  return na === nb || na.includes(nb) || nb.includes(na);
}

function currencyCode(s: string): string {
  return (s.match(/[A-Z]{3}/) || [''])[0];
}

/**
 * Extract all container numbers, seal numbers and types from B/L text.
 * Container number format: 4 uppercase letters + 6-7 digits (e.g. ARKU2326996).
 */
function extractContainers(content: string): Array<{ container_no: string; seal_no?: string; type?: string }> {
  const containers: Array<{ container_no: string; seal_no?: string; type?: string }> = [];
  const seen = new Set<string>();
  // Standard container number: 4 letters (owner code + category) + 7 digits
  const contRe = /\b([A-Z]{4}\d{6,7})\b/g;
  let m: RegExpExecArray | null;
  while ((m = contRe.exec(content)) !== null) {
    const container_no = m[1];
    if (seen.has(container_no)) continue;
    seen.add(container_no);
    // Look in the ~200 chars following the container number for seal and type
    const ctx = content.slice(m.index, m.index + 250);
    const sealMatch =
      ctx.match(/(?:seal\s*(?:no\.?)?|s\/no\.?)[:\s]*([A-Z0-9]{4,})/i) ||
      ctx.match(/\bN(\d{6,})\b/) ||           // common seal pattern e.g. N2319440
      ctx.match(/\/\s*([A-Z0-9]{4,})/);       // CONT / SEAL format
    const typeMatch = ctx.match(/\b((?:20|40|45)['\u2019`]?\s*(?:GP|HC|DV|OT|FR)?)\b/i);
    containers.push({
      container_no,
      seal_no: sealMatch?.[1]?.trim(),
      type: typeMatch?.[1]?.replace(/\s+/g, '').trim(),
    });
  }
  return containers;
}

// ─── Enhanced local analysis ──────────────────────────────────────────────────

export function analyzeDocumentsLocally(
  documents: { name: string; content: string }[]
): TradeDocumentAnalysis {
  const extracted_fields: ExtractedFields = {};
  const matches: Match[] = [];
  const discrepancies: Discrepancy[] = [];
  const missing_documents: string[] = [];
  const field_confidence: FieldConfidence[] = [];

  // ── Identify document types using structured detector ──
  const classified = documents.map(d => ({
    ...d,
    docType: detectDocumentType(d.content, d.name),
  }));
  const byType = (t: ReturnType<typeof detectDocumentType>) => classified.find(d => d.docType === t);

  const docTypes = {
    lc:          byType('letter_of_credit'),
    invoice:     byType('commercial_invoice'),
    packingList: byType('packing_list'),
    bol:         byType('bill_of_lading'),
    coo:         byType('certificate_of_origin'),
    proforma:    byType('proforma_invoice'),
  };

  if (!docTypes.lc)        missing_documents.push('Letter of Credit');
  if (!docTypes.invoice)   missing_documents.push('Commercial Invoice');
  if (!docTypes.packingList) missing_documents.push('Packing List');
  if (!docTypes.bol)       missing_documents.push('Bill of Lading');
  if (!docTypes.coo)       missing_documents.push('Certificate of Origin');

  if (!docTypes.lc) {
    discrepancies.push({
      type: 'missing_lc',
      severity: 'critical',
      description: 'No Letter of Credit document found. Cannot perform discrepancy check without LC.',
    });
  }

  // ── Extract LC fields ──
  if (docTypes.lc) {
    const lc = docTypes.lc.content;
    const lcf: ExtractedFields['letter_of_credit'] = {
      lc_number:            extractField(lc, ['lc no', 'credit no', 'letter of credit no', 'lc number', 'credit number', 'documentary credit no']),
      issue_date:           extractField(lc, ['issue date', 'date of issue', 'issued on']),
      expiry_date:          extractField(lc, ['expiry date', 'expiration date', 'valid until', 'expires on']),
      applicant:            extractField(lc, ['applicant', 'buyer', 'importer', 'opener']),
      beneficiary:          extractField(lc, ['beneficiary', 'seller', 'exporter', 'supplier']),
      currency:             extractField(lc, ['currency']) || currencyCode(lc) || undefined,
      amount:               extractField(lc, ['amount', 'credit amount', 'value', 'credit value']) || extractAmount(lc),
      latest_shipment_date: extractField(lc, ['latest shipment', 'shipment date', 'ship not later', 'latest date of shipment']),
      port_of_loading:      extractField(lc, ['port of loading', 'loading port', 'from port', 'place of taking']),
      port_of_discharge:    extractField(lc, ['port of discharge', 'discharge port', 'destination port', 'place of delivery']),
      goods_description:    extractField(lc, ['goods', 'merchandise', 'commodity', 'description of goods', 'description of commodity']),
      quantity:             extractField(lc, ['quantity', 'qty', 'total quantity']),
      unit_price:           extractField(lc, ['unit price', 'price per unit', 'unit cost']),
      incoterms:            extractField(lc, ['incoterms', 'incoterm', 'trade terms', 'delivery terms']),
      payment_terms:        extractField(lc, ['payment terms', 'available by', 'payment at']),
      partial_shipment:     extractField(lc, ['partial shipment']),
      transhipment:         extractField(lc, ['transhipment', 'transshipment']),
      presentation_days:    extractField(lc, ['presentation period', 'documents must be presented', 'presented within']),
    };
    extracted_fields.letter_of_credit = lcf;

    // Confidence scoring for LC
    Object.entries(lcf).forEach(([k, v]) => {
      if (v) field_confidence.push({ field: `lc.${k}`, value: v, confidence: 0.75, source: 'Letter of Credit' });
    });
  }

  // ── Extract Invoice fields ──
  if (docTypes.invoice) {
    const inv = docTypes.invoice.content;
    const invf: ExtractedFields['commercial_invoice'] = {
      invoice_number: extractField(inv, ['invoice no', 'invoice number', 'inv no', 'invoice #']),
      invoice_date:   extractField(inv, ['invoice date', 'date of invoice', 'dated']),
      seller:         extractField(inv, ['seller', 'exporter', 'shipper', 'from', 'sold by']),
      buyer:          extractField(inv, ['buyer', 'importer', 'consignee', 'to', 'sold to', 'bill to']),
      currency:       extractField(inv, ['currency']) || currencyCode(inv) || undefined,
      total_amount:   extractField(inv, ['total amount', 'total', 'invoice amount', 'grand total', 'amount due']) || extractAmount(inv),
      goods_description: extractField(inv, ['goods', 'description', 'commodity', 'item description']),
      quantity:       extractField(inv, ['quantity', 'qty', 'total quantity']),
      unit_price:     extractField(inv, ['unit price', 'price per unit']),
      incoterms:      extractField(inv, ['incoterms', 'trade terms', 'delivery terms']),
    };
    extracted_fields.commercial_invoice = invf;
    Object.entries(invf).forEach(([k, v]) => {
      if (v) field_confidence.push({ field: `invoice.${k}`, value: v, confidence: 0.7, source: 'Commercial Invoice' });
    });
  }

  // ── Extract Packing List fields ──
  if (docTypes.packingList) {
    const pl = docTypes.packingList.content;
    extracted_fields.packing_list = {
      packing_list_number: extractField(pl, ['packing list no', 'pl no', 'packing list number']),
      date:                extractField(pl, ['date', 'packing date']),
      total_packages:      extractField(pl, ['total packages', 'total cartons', 'total pieces', 'number of packages']),
      total_gross_weight:  extractField(pl, ['total gross weight', 'gross weight', 'total weight']),
      total_net_weight:    extractField(pl, ['total net weight', 'net weight']),
      goods_description:   extractField(pl, ['goods', 'description', 'commodity']),
    };
  }

  // ── Extract Bill of Lading fields ──
  if (docTypes.bol) {
    const bol = docTypes.bol.content;
    const containers = extractContainers(bol);
    const bolf: ExtractedFields['bill_of_lading'] = {
      bl_number:        extractField(bol, ['b\\/l no', 'bl no', 'bill of lading no', 'bl number', 'b/l number']),
      issue_date:       extractField(bol, ['issue date', 'date of issue', 'date']),
      shipper:          extractField(bol, ['shipper', 'exporter', 'sender', 'consignor']),
      consignee:        extractField(bol, ['consignee', 'to order', 'delivered to']),
      notify_party:     extractField(bol, ['notify party', 'notify', 'also notify']),
      vessel_name:      extractField(bol, ['vessel', 'vessel name', 'ship name', 'carrying vessel']),
      voyage_number:    extractField(bol, ['voyage no', 'voyage number', 'voyage']),
      port_of_loading:  extractField(bol, ['port of loading', 'loading port', 'port of receipt']),
      port_of_discharge:extractField(bol, ['port of discharge', 'discharge port', 'port of delivery']),
      shipment_date:    extractField(bol, ['shipment date', 'on board date', 'laden on board', 'shipped on board date', 'date on board']),
      goods_description:extractField(bol, ['goods', 'description', 'commodity', 'particulars']),
      freight_terms:    extractField(bol, ['freight', 'freight terms', 'freight payable']),
      total_packages:   extractField(bol, ['total packages', 'number of packages', 'total cartons']),
      gross_weight:     extractField(bol, ['gross weight', 'total gross weight']),
      containers: containers.length > 0 ? containers : undefined,
    };
    extracted_fields.bill_of_lading = bolf;
    Object.entries(bolf).forEach(([k, v]) => {
      if (v && typeof v === 'string') field_confidence.push({ field: `bol.${k}`, value: v, confidence: 0.7, source: 'Bill of Lading' });
    });
    if (containers.length > 0) {
      field_confidence.push({ field: 'bol.containers', value: `${containers.length} container(s)`, confidence: 0.85, source: 'Bill of Lading' });
    }
  }

  // ── Extract Certificate of Origin ──
  if (docTypes.coo) {
    const coo = docTypes.coo.content;
    extracted_fields.certificate_of_origin = {
      certificate_number: extractField(coo, ['certificate no', 'certificate number', 'co no']),
      issue_date:         extractField(coo, ['issue date', 'date of issue', 'date']),
      exporter:           extractField(coo, ['exporter', 'seller', 'manufacturer', 'producer']),
      country_of_origin:  extractField(coo, ['country of origin', 'origin', 'produced in', 'made in']),
      goods_description:  extractField(coo, ['goods', 'description', 'commodity']),
    };
  }

  // ── Extract Proforma Invoice ──
  // Uses structured detection result; falls back to LC-text reference lookup.
  const proformaDoc = docTypes.proforma;
  if (proformaDoc) {
    const pi = proformaDoc.content;
    const pif: ExtractedFields['proforma_invoice'] = {
      invoice_number: extractField(pi, ['proforma invoice no', 'proforma no', 'p\\/i no', 'invoice no', 'invoice number']),
      invoice_date:   extractField(pi, ['date', 'proforma date', 'issue date']),
      seller:         extractField(pi, ['seller', 'exporter', 'beneficiary', 'from']),
      buyer:          extractField(pi, ['buyer', 'importer', 'applicant', 'to']),
      currency:       extractField(pi, ['currency']),
      total_amount:   extractField(pi, ['total amount', 'total', 'grand total', 'amount']),
      goods_description: extractField(pi, ['goods', 'description', 'commodity', 'item']),
      quantity:       extractField(pi, ['quantity', 'qty']),
      unit_price:     extractField(pi, ['unit price', 'price per unit', 'price']),
      incoterms:      extractField(pi, ['incoterms', 'trade terms', 'delivery terms']),
    };
    extracted_fields.proforma_invoice = pif;
    Object.entries(pif).forEach(([k, v]) => {
      if (v) field_confidence.push({ field: `proforma.${k}`, value: v, confidence: 0.65, source: 'Proforma Invoice' });
    });
  } else {
    // No standalone proforma doc — try to extract proforma reference from LC text
    const lcText = docTypes.lc?.content ?? '';
    const piNumMatch = lcText.match(/proforma\s*invoice\s*(?:no\.?|number)?\s*[:\s]+([A-Z0-9/\-]+)/i);
    const piDateMatch = lcText.match(/proforma\s*invoice\s*(?:no\.?[^\n]*?)dated?\s*[:\s]+([0-9./\-]+)/i);
    if (piNumMatch || piDateMatch) {
      extracted_fields.proforma_invoice = {
        invoice_number: piNumMatch?.[1]?.trim(),
        invoice_date:   piDateMatch?.[1]?.trim(),
      };
    }
  }

  // ── Cross-document checks ──
  const lcf = extracted_fields.letter_of_credit;
  const invf = extracted_fields.commercial_invoice;
  const bolf = extracted_fields.bill_of_lading;
  const plf = extracted_fields.packing_list;

  if (lcf && invf) {
    // Currency
    if (lcf.currency && invf.currency) {
      const lcCurr = currencyCode(lcf.currency) || lcf.currency.slice(0, 3).toUpperCase();
      const invCurr = currencyCode(invf.currency) || invf.currency.slice(0, 3).toUpperCase();
      const ok = lcCurr === invCurr;
      matches.push({ field: 'Currency', lc_value: lcCurr, document_type: 'Commercial Invoice', document_value: invCurr, status: ok ? 'match' : 'mismatch' });
      if (!ok) discrepancies.push({ type: 'currency_mismatch', severity: 'critical', description: `Currency mismatch: LC requires ${lcCurr} but invoice shows ${invCurr}`, lc_reference: lcCurr, document_reference: invCurr, ucp_rule: 'UCP 600 Art. 18' });
    }

    // Goods description
    if (lcf.goods_description && invf.goods_description) {
      const lcG = lcf.goods_description.toLowerCase();
      const invG = invf.goods_description.toLowerCase();
      const firstWord = lcG.split(/\s+/)[0];
      const ok = invG.includes(firstWord) || lcG.includes(invG.split(/\s+/)[0]);
      matches.push({ field: 'Goods Description', lc_value: lcf.goods_description, document_type: 'Commercial Invoice', document_value: invf.goods_description, status: ok ? 'match' : 'mismatch' });
      if (!ok) discrepancies.push({ type: 'goods_description_mismatch', severity: 'warning', description: 'Goods description in Commercial Invoice does not appear to match LC requirements', lc_reference: lcf.goods_description, document_reference: invf.goods_description, ucp_rule: 'UCP 600 Art. 18' });
    }

    // Beneficiary vs Invoice seller
    if (lcf.beneficiary && invf.seller) {
      const lcB = lcf.beneficiary.toLowerCase();
      const invS = invf.seller.toLowerCase();
      const firstWord = lcB.split(/\s+/)[0];
      const ok = invS.includes(firstWord) || lcB.includes(invS.split(/\s+/)[0]);
      matches.push({ field: 'Beneficiary / Seller', lc_value: lcf.beneficiary, document_type: 'Commercial Invoice', document_value: invf.seller, status: ok ? 'match' : 'mismatch' });
      if (!ok) discrepancies.push({ type: 'beneficiary_mismatch', severity: 'critical', description: `Beneficiary name in LC does not match seller on invoice: "${lcf.beneficiary}" vs "${invf.seller}"`, lc_reference: lcf.beneficiary, document_reference: invf.seller, ucp_rule: 'UCP 600 Art. 14(d)' });
    }

    // Amount check (invoice must not exceed LC)
    if (lcf.amount && invf.total_amount) {
      const lcAmt = parseFloat(lcf.amount.replace(/[^0-9.]/g, ''));
      const invAmt = parseFloat(invf.total_amount.replace(/[^0-9.]/g, ''));
      if (!isNaN(lcAmt) && !isNaN(invAmt)) {
        const ok = invAmt <= lcAmt * 1.001; // 0.1% tolerance for rounding
        matches.push({ field: 'Amount', lc_value: lcf.amount, document_type: 'Commercial Invoice', document_value: invf.total_amount, status: ok ? 'match' : 'mismatch' });
        if (!ok) discrepancies.push({ type: 'amount_exceeds_lc', severity: 'critical', description: `Invoice amount (${invf.total_amount}) exceeds LC amount (${lcf.amount})`, lc_reference: lcf.amount, document_reference: invf.total_amount, ucp_rule: 'UCP 600 Art. 18(b)' });
      }
    }
  }

  if (lcf && bolf) {
    // Port of Loading
    if (lcf.port_of_loading && bolf.port_of_loading) {
      const ok = portsMatch(lcf.port_of_loading, bolf.port_of_loading);
      matches.push({ field: 'Port of Loading', lc_value: lcf.port_of_loading, document_type: 'Bill of Lading', document_value: bolf.port_of_loading, status: ok ? 'match' : 'mismatch' });
      if (!ok) discrepancies.push({ type: 'port_of_loading_mismatch', severity: 'warning', description: `Port of Loading discrepancy: LC requires "${lcf.port_of_loading}" but B/L shows "${bolf.port_of_loading}"`, ucp_rule: 'UCP 600 Art. 20' });
    }

    // Port of Discharge
    if (lcf.port_of_discharge && bolf.port_of_discharge) {
      const ok = portsMatch(lcf.port_of_discharge, bolf.port_of_discharge);
      matches.push({ field: 'Port of Discharge', lc_value: lcf.port_of_discharge, document_type: 'Bill of Lading', document_value: bolf.port_of_discharge, status: ok ? 'match' : 'mismatch' });
      if (!ok) discrepancies.push({ type: 'port_of_discharge_mismatch', severity: 'warning', description: `Port of Discharge discrepancy: LC requires "${lcf.port_of_discharge}" but B/L shows "${bolf.port_of_discharge}"`, ucp_rule: 'UCP 600 Art. 20' });
    }

    // Shipment date vs latest shipment date
    if (lcf.latest_shipment_date && bolf.shipment_date) {
      matches.push({ field: 'Shipment Date', lc_value: `Latest: ${lcf.latest_shipment_date}`, document_type: 'Bill of Lading', document_value: bolf.shipment_date, status: 'match' });
      // We can't reliably parse all date formats, so flag as info for human review
      discrepancies.push({ type: 'shipment_date_review', severity: 'info', description: `Verify shipment date "${bolf.shipment_date}" is on or before LC latest shipment date "${lcf.latest_shipment_date}"`, lc_reference: lcf.latest_shipment_date, document_reference: bolf.shipment_date, ucp_rule: 'UCP 600 Art. 14(c)' });
    }

    // Beneficiary vs B/L shipper
    if (lcf.beneficiary && bolf.shipper) {
      const lcB = lcf.beneficiary.toLowerCase();
      const bolS = bolf.shipper.toLowerCase();
      const firstWord = lcB.split(/\s+/)[0];
      const ok = bolS.includes(firstWord) || lcB.includes(bolS.split(/\s+/)[0]);
      matches.push({ field: 'Beneficiary / Shipper', lc_value: lcf.beneficiary, document_type: 'Bill of Lading', document_value: bolf.shipper, status: ok ? 'match' : 'mismatch' });
      if (!ok) discrepancies.push({ type: 'shipper_mismatch', severity: 'warning', description: `B/L shipper "${bolf.shipper}" does not match LC beneficiary "${lcf.beneficiary}"`, ucp_rule: 'UCP 600 Art. 14(d)' });
    }
  }

  // Expiry date check (informational)
  if (lcf?.expiry_date) {
    discrepancies.push({ type: 'expiry_date_review', severity: 'info', description: `LC expires: ${lcf.expiry_date}. Verify all presentation documents are within the presentation period.`, lc_reference: lcf.expiry_date, ucp_rule: 'UCP 600 Art. 6' });
  }

  // ── Build form autofill (LC is primary source of truth) ──
  const company_form_autofill: CompanyFormAutofill = {
    // LC-only fields — never overwrite with secondary document values
    applicant_name:        lcf?.applicant,
    beneficiary_name:      lcf?.beneficiary,
    lc_number:             lcf?.lc_number,
    lc_amount:             lcf?.amount,
    lc_currency:           lcf?.currency,
    // latest_shipment_date is the LC deadline — NOT the same as B/L shipment_date
    latest_shipment_date:  lcf?.latest_shipment_date,
    // Ports: LC is reference; B/L used only if LC is absent
    port_of_loading:       lcf?.port_of_loading  ?? bolf?.port_of_loading,
    port_of_discharge:     lcf?.port_of_discharge ?? bolf?.port_of_discharge,
    // Goods description: LC first, invoice as fallback only
    goods_description:     lcf?.goods_description ?? invf?.goods_description,
  };

  // ── Summary ──
  const docCount = documents.length;
  const criticalCount = discrepancies.filter(d => d.severity === 'critical').length;
  const warningCount  = discrepancies.filter(d => d.severity === 'warning').length;
  const infoCount     = discrepancies.filter(d => d.severity === 'info').length;
  const missingCount  = missing_documents.length;

  let summary = `Analysed ${docCount} trade document${docCount !== 1 ? 's' : ''}. `;
  if (criticalCount === 0 && warningCount === 0 && missingCount === 0) {
    summary += 'No critical discrepancies found.';
    if (infoCount > 0) summary += ` ${infoCount} item${infoCount !== 1 ? 's' : ''} require manual review.`;
  } else {
    if (criticalCount > 0) summary += `${criticalCount} critical discrepanc${criticalCount !== 1 ? 'ies' : 'y'}. `;
    if (warningCount > 0) summary += `${warningCount} warning${warningCount !== 1 ? 's' : ''}. `;
    if (missingCount > 0) summary += `Missing: ${missing_documents.join(', ')}.`;
  }

  return {
    extracted_fields,
    field_confidence,
    matches,
    discrepancies,
    missing_documents,
    company_form_autofill,
    summary,
    ai_powered: false,
    analysis_source: 'local',
  };
}

// ─── AI Analysis via local Express server → Google Gemini ────────────────────
// Calls /api/analyze on the local Express server (server/index.js).
// The server holds the Gemini API key server-side and never exposes it.
// Returns a TradeDocumentAnalysis on success, throws on failure.
// Caller (AnalysisModal) should catch and fall back to analyzeDocumentsLocally.

export async function analyzeWithAI(
  documents: { name: string; content: string }[],
): Promise<TradeDocumentAnalysis> {
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documents }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let msg = `AI analysis failed (${response.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed.error) msg = parsed.error;
    } catch { /* ignore */ }
    throw new Error(msg);
  }

  const data = await response.json();

  if (!data.analysis) {
    throw new Error('AI service returned an unexpected response');
  }

  const ai = data.analysis as TradeDocumentAnalysis;
  if (!ai.extracted_fields || !Array.isArray(ai.discrepancies)) {
    throw new Error('AI response missing required fields');
  }

  // Normalise optional arrays that Gemini sometimes omits when empty
  if (!Array.isArray(ai.missing_documents)) ai.missing_documents = [];
  if (!Array.isArray(ai.matches)) ai.matches = [];
  if (!ai.company_form_autofill || typeof ai.company_form_autofill !== 'object') {
    ai.company_form_autofill = {};
  }
  if (typeof ai.summary !== 'string') ai.summary = '';

  return { ...ai, ai_powered: true, analysis_source: 'ai' };
}

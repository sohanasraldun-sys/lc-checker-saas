import {
  Document,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  AlignmentType,
  BorderStyle,
  WidthType,
  TableLayoutType,
  Packer,
  UnderlineType,
  ShadingType,
  PageOrientation,
} from 'docx';
import { saveAs } from 'file-saver';
import type { TradeDocumentAnalysis } from './analysisService';

// ─── Field Schema ────────────────────────────────────────────────────────────

export interface DocumentFields {
  certificate_number: string;
  date: string;
  lc_number: string;
  lc_issue_date: string;
  lc_amount: string;
  applicant: string;
  beneficiary: string;
  proforma_invoice_number: string;
  proforma_invoice_date: string;
  proforma_invoice_amount: string;
  invoice_number: string;
  invoice_date: string;
  invoice_amount: string;
  bl_number: string;
  vessel_name: string;
  voyage_number: string;
  shipment_date: string;
  inspection_date: string;
  loading_port: string;
  discharge_port: string;
  origin_country: string;
  total_containers: string;
  containers: string;  // one per line: "CONT_NO / SEAL_NO / TYPE"
  gross_weight: string;
  net_weight: string;
  total_packages: string;
  goods_description: string;
  marks_numbers: string;
  conclusion: string;
  report_number: string;
}

export const FIELD_LABELS: Record<keyof DocumentFields, string> = {
  certificate_number: 'Certificate Number',
  date: 'Date',
  lc_number: 'L/C Number',
  lc_issue_date: 'L/C Issue Date',
  lc_amount: 'Total L/C Amount',
  applicant: 'Applicant',
  beneficiary: 'Beneficiary',
  proforma_invoice_number: 'Proforma Invoice No.',
  proforma_invoice_date: 'Proforma Invoice Date',
  proforma_invoice_amount: 'Proforma Invoice Amount',
  invoice_number: 'Commercial Invoice No.',
  invoice_date: 'Invoice Date',
  invoice_amount: 'Invoice Amount',
  bl_number: 'B/L No.',
  vessel_name: 'Vessel Name',
  voyage_number: 'Voyage No.',
  shipment_date: 'Shipped On Board Date',
  inspection_date: 'Date of Inspection',
  loading_port: 'Port of Loading',
  discharge_port: 'Port of Discharge',
  origin_country: 'Origin of Goods',
  total_containers: 'Total Containers',
  containers: 'Container List (No. / Seal / Type)',
  gross_weight: 'Total Gross Weight',
  net_weight: 'Total Net Weight',
  total_packages: 'Total Packages',
  goods_description: 'Description of Goods and/or Services',
  marks_numbers: 'Marks & Numbers',
  conclusion: 'Conclusion',
  report_number: 'Report Number',
};

export const CERTIFICATE_FIELDS: (keyof DocumentFields)[] = [
  'certificate_number', 'date',
  'lc_number', 'lc_issue_date', 'lc_amount',
  'applicant', 'beneficiary',
  'proforma_invoice_number', 'proforma_invoice_date', 'proforma_invoice_amount',
  'invoice_number', 'invoice_date', 'invoice_amount',
  'bl_number', 'vessel_name', 'voyage_number',
  'shipment_date', 'inspection_date',
  'loading_port', 'total_containers',
  'discharge_port', 'origin_country',
  'containers',
  'gross_weight', 'net_weight', 'total_packages',
  'goods_description', 'conclusion',
];

export const REPORT_FIELDS: (keyof DocumentFields)[] = [
  'certificate_number', 'report_number', 'date',
  'applicant', 'beneficiary',
  'lc_number', 'inspection_date',
  'invoice_number', 'invoice_amount',
  'total_containers', 'origin_country',
  'containers',
  'bl_number', 'vessel_name', 'voyage_number',
  'gross_weight', 'net_weight', 'total_packages',
  'goods_description',
];

// ─── Field Extraction ────────────────────────────────────────────────────────

/** Prefix currency only if the value doesn't already start with a 3-letter code */
function fmtAmount(currency: string | undefined, amount: string | undefined): string {
  if (!amount) return '';
  if (/^[A-Z]{3}\s/.test(amount.trim())) return amount.trim();
  return `${currency ?? 'USD'} ${amount}`.trim();
}

export function extractDocumentFields(analysis: TradeDocumentAnalysis): Partial<DocumentFields> {
  const lc  = analysis.extracted_fields.letter_of_credit;
  const inv = analysis.extracted_fields.commercial_invoice;
  const bol = analysis.extracted_fields.bill_of_lading;
  const pl  = analysis.extracted_fields.packing_list;
  const coo = analysis.extracted_fields.certificate_of_origin;
  const pi  = analysis.extracted_fields.proforma_invoice;

  return {
    date: new Date().toLocaleDateString('en-GB').replace(/\//g, '.'),

    // ── LC fields: sourced from LC only ──────────────────────────────────────
    lc_number:     lc?.lc_number  ?? '',
    lc_issue_date: lc?.issue_date ?? '',
    lc_amount:     fmtAmount(lc?.currency, lc?.amount),
    applicant:     lc?.applicant  ?? '',
    beneficiary:   lc?.beneficiary ?? '',
    // goods_description from LC is the authoritative specification
    goods_description: lc?.goods_description ?? inv?.goods_description ?? '',

    // ── Proforma invoice: sourced from proforma_invoice only ─────────────────
    proforma_invoice_number: pi?.invoice_number ?? '',
    proforma_invoice_date:   pi?.invoice_date   ?? '',
    proforma_invoice_amount: fmtAmount(pi?.currency, pi?.total_amount),

    // ── Commercial invoice: sourced from commercial_invoice only ─────────────
    invoice_number: inv?.invoice_number ?? '',
    invoice_date:   inv?.invoice_date   ?? '',
    invoice_amount: fmtAmount(inv?.currency, inv?.total_amount),

    // ── Bill of Lading: sourced from bill_of_lading only ─────────────────────
    bl_number:     bol?.bl_number    ?? '',
    vessel_name:   bol?.vessel_name  ?? '',
    voyage_number: bol?.voyage_number ?? '',
    // shipment_date = actual on-board date from B/L (NOT the LC latest-shipment deadline)
    shipment_date: bol?.shipment_date ?? '',
    // Ports: B/L has actual ports; fall back to LC if B/L absent
    loading_port:   bol?.port_of_loading   ?? lc?.port_of_loading  ?? '',
    discharge_port: bol?.port_of_discharge ?? lc?.port_of_discharge ?? '',

    // ── Weight / packages: packing list primary, B/L fallback ────────────────
    gross_weight:   pl?.total_gross_weight ?? bol?.gross_weight  ?? '',
    net_weight:     pl?.total_net_weight   ?? '',
    total_packages: pl?.total_packages     ?? bol?.total_packages ?? '',

    // ── Certificate of Origin ─────────────────────────────────────────────────
    origin_country: coo?.country_of_origin ?? '',

    // ── Container list from B/L — one per line: "CONT / SEAL / TYPE" ─────────
    containers: bol?.containers
      ?.map(c => [c.container_no, c.seal_no, c.type].filter(Boolean).join(' / '))
      .join('\n') ?? '',
    total_containers: bol?.containers
      ? String(bol.containers.length)
      : '',
  };
}

export function defaultFields(): Partial<DocumentFields> {
  return {
    certificate_number: 'AIC/MTSMA',
    date: new Date().toLocaleDateString('en-GB').replace(/\//g, '.'),
    report_number: '00-01',
    conclusion:
      'BASED ON THE INSPECTION OF THE ABOVE MENTIONED CONSIGNMENT, WE ARE CERTIFYING THAT THE DESCRIPTION OF GOODS ARE IN ACCORDANCE WITH SPECIFICATIONS MENTIONED IN THE PROFORMA INVOICE.',
  };
}

export function mergeFields(
  analysis: TradeDocumentAnalysis | null,
  overrides?: Partial<DocumentFields>,
): DocumentFields {
  const base: DocumentFields = {
    certificate_number: '', date: '', lc_number: '', lc_issue_date: '',
    lc_amount: '', applicant: '', beneficiary: '',
    proforma_invoice_number: '', proforma_invoice_date: '', proforma_invoice_amount: '',
    invoice_number: '', invoice_date: '', invoice_amount: '',
    bl_number: '', vessel_name: '', voyage_number: '',
    shipment_date: '', inspection_date: '',
    loading_port: '', discharge_port: '', origin_country: '', total_containers: '',
    containers: '',
    gross_weight: '', net_weight: '', total_packages: '',
    goods_description: '', marks_numbers: '', conclusion: '', report_number: '',
  };
  const defaults   = defaultFields();
  const extracted  = analysis ? extractDocumentFields(analysis) : {};
  return { ...base, ...defaults, ...extracted, ...overrides };
}

// ─── Shared Helpers ───────────────────────────────────────────────────────────

const FONT_SIZE = 18; // 9 pt in half-points
const FONT_MIN  = 14; // 7 pt — minimum for readability

/**
 * Sanitise a field value for output:
 * - Take only the FIRST line (no stray newlines from extraction)
 * - Strip leading symbols and trailing commas/semicolons
 * - Truncate to `maxLen` characters so no single value breaks layout
 */
function clean(val: string | undefined, maxLen = 250): string {
  if (!val) return '';
  return val
    .split(/[\n\r]/)[0]
    .replace(/^[#"'`*\s]+/, '')
    .replace(/[,;]\s*$/, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Return a reduced half-point font size when the value is long,
 * preventing text from breaking the fixed-width cell layout.
 */
function adaptSize(val: string, normal = FONT_SIZE, min = FONT_MIN): number {
  const len = (val || '').length;
  if (len > 120) return min;
  if (len > 60)  return Math.max(min, normal - 2);
  return normal;
}

const noBorder = {
  top:    { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left:   { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right:  { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const thinBorder = {
  top:    { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  left:   { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  right:  { style: BorderStyle.SINGLE, size: 4, color: '000000' },
};

/** Plain cell with optional shade / bold / colSpan */
function cell(
  text: string,
  opts: { bold?: boolean; shade?: boolean; width?: number; colSpan?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {},
) {
  const v  = clean(text);
  const sz = adaptSize(v);
  return new TableCell({
    columnSpan: opts.colSpan,
    width: opts.width !== undefined ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    borders: thinBorder,
    shading: opts.shade ? { type: ShadingType.CLEAR, fill: 'D9E1F2' } : undefined,
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        spacing: { before: 40, after: 40 },
        children: [new TextRun({ text: v || text, bold: opts.bold ?? false, size: sz })],
      }),
    ],
  });
}

/** Cell that renders "LABEL: value" in one paragraph — no overlap, text wraps */
function lvCell(
  label: string,
  value: string,
  width?: number,
  opts: { align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {},
) {
  const v  = clean(value);
  const sz = adaptSize(v);
  return new TableCell({
    width: width !== undefined ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    borders: thinBorder,
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        spacing: { before: 40, after: 40 },
        children: [
          new TextRun({ text: `${label}: `, bold: true, size: sz }),
          new TextRun({ text: v, size: sz }),
        ],
      }),
    ],
  });
}

/** Multi-line cell: bold label on line 1, value lines below (max 6 lines) */
function multilineCell(label: string, value: string, width?: number) {
  const MAX_LINES = 6;
  const lines = (value || '')
    .split(/[\n\r]/)
    .map(l => clean(l))
    .filter(Boolean)
    .slice(0, MAX_LINES);
  const combined = lines.join(' ');
  const sz = adaptSize(combined);
  return new TableCell({
    width: width !== undefined ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    borders: thinBorder,
    children: [
      new Paragraph({
        spacing: { before: 40, after: 20 },
        children: [new TextRun({ text: label, bold: true, size: sz })],
      }),
      ...(lines.length > 0
        ? lines.map(line =>
            new Paragraph({
              spacing: { before: 0, after: 20 },
              children: [new TextRun({ text: line, size: sz })],
            }),
          )
        : [new Paragraph({ spacing: { before: 0, after: 20 }, children: [new TextRun({ text: ' ' })] })]),
      new Paragraph({ spacing: { before: 0, after: 40 }, children: [new TextRun({ text: '' })] }),
    ],
  });
}

// ─── Certificate Generator ───────────────────────────────────────────────────

export async function generateCertificate(fields: DocumentFields): Promise<void> {
  const vessel = [fields.vessel_name, fields.voyage_number].filter(Boolean).join(' / ');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.PORTRAIT },
            margin: { top: 720, bottom: 720, left: 900, right: 900 },
          },
        },
        children: [

          // ── Title ─────────────────────────────────────────────────────────
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 60 },
            children: [
              new TextRun({
                text: 'INSPECTION CERTIFICATE',
                bold: true,
                size: 32,
                underline: { type: UnderlineType.SINGLE },
              }),
            ],
          }),

          // ── Cert No + Date row (no borders) ───────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 65, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        spacing: { before: 0, after: 20 },
                        children: [
                          new TextRun({
                            text: `CERTIFICATE No: ${fields.certificate_number || 'AIC/MTSMA'}`,
                            bold: true,
                            size: 22,
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 35, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        spacing: { before: 0, after: 20 },
                        children: [
                          new TextRun({ text: `DATE: ${fields.date || ''}`, bold: true, size: FONT_SIZE }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          // ── ORIGINAL + INCLUDING row (no borders) ─────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 35, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        spacing: { before: 0, after: 20 },
                        children: [
                          new TextRun({
                            text: 'ORIGINAL',
                            bold: true,
                            size: FONT_SIZE,
                            underline: { type: UnderlineType.SINGLE },
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 65, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        spacing: { before: 0, after: 20 },
                        children: [
                          new TextRun({
                            text: 'INCLUDING:- QUALITY, QUANTITY & PACKING',
                            bold: true,
                            size: FONT_SIZE,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          new Paragraph({ spacing: { before: 60, after: 0 } }),

          // ── L/C row ───────────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('L/C NUMBER', fields.lc_number, 34),
                  lvCell('DATE OF ISSUE', fields.lc_issue_date, 33),
                  lvCell('TOTAL L/C AMOUNT', fields.lc_amount, 33),
                ],
              }),
            ],
          }),

          // ── Applicant + Beneficiary (side by side) ────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  multilineCell('APPLICANT:', fields.applicant, 50),
                  multilineCell('BENEFICIARY:', fields.beneficiary, 50),
                ],
              }),
            ],
          }),

          // ── Proforma + Commercial Invoice ─────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('PROFORMA INVOICE No', fields.proforma_invoice_number, 40),
                  lvCell('DATED', fields.proforma_invoice_date, 30),
                  lvCell('AMOUNT', fields.proforma_invoice_amount, 30),
                ],
              }),
              new TableRow({
                children: [
                  lvCell('COMMERCIAL INVOICE No', fields.invoice_number, 40),
                  lvCell('DATED', fields.invoice_date, 30),
                  lvCell('AMOUNT', fields.invoice_amount, 30),
                ],
              }),
            ],
          }),

          // ── B/L + Vessel ──────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('B/L No', fields.bl_number, 38),
                  lvCell("VESSEL'S & VOYAGE NO.", vessel, 62),
                ],
              }),
            ],
          }),

          // ── Shipment + Inspection dates ───────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('SHIPPED ON BOARD DATE', fields.shipment_date, 50),
                  lvCell('DATE OF INSPECTION', fields.inspection_date, 50),
                ],
              }),
            ],
          }),

          // ── Ports + Containers + Origin ───────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('PORT OF LOADING', fields.loading_port, 60),
                  lvCell('TOTAL CONTAINERS', fields.total_containers, 40),
                ],
              }),
              new TableRow({
                children: [
                  lvCell('PORT OF DISCHARGE', fields.discharge_port, 60),
                  lvCell('ORIGIN OF GOODS', fields.origin_country, 40),
                ],
              }),
            ],
          }),

          // ── Weight table ──────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  cell('TOTAL GROSS WEIGHT', { bold: true, shade: true, width: 34 }),
                  cell('TOTAL PACKAGES',     { bold: true, shade: true, width: 33 }),
                  cell('TOTAL NET WEIGHT',   { bold: true, shade: true, width: 33 }),
                ],
              }),
              new TableRow({
                children: [
                  cell(fields.gross_weight   || ' ', { width: 34 }),
                  cell(fields.total_packages || ' ', { width: 33 }),
                  cell(fields.net_weight     || ' ', { width: 33 }),
                ],
              }),
            ],
          }),

          new Paragraph({ spacing: { before: 40, after: 0 } }),

          // ── Description of Goods ──────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: thinBorder,
                    children: [
                      new Paragraph({
                        spacing: { before: 40, after: 20 },
                        children: [
                          new TextRun({ text: 'DESCRIPTION OF GOODS AND/OR SERVICES:', bold: true, size: FONT_SIZE }),
                        ],
                      }),
                      ...((fields.goods_description || ' ')
                        .split(/[\n\r]/)
                        .map(l => clean(l))
                        .filter(Boolean)
                        .slice(0, 12)
                        .map(line => {
                          const sz = adaptSize(line);
                          return new Paragraph({
                            spacing: { before: 0, after: 20 },
                            children: [new TextRun({ text: line, size: sz })],
                          });
                        })),
                      new Paragraph({
                        spacing: { before: 0, after: 40 },
                        children: [new TextRun({ text: '' })],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          // ── Conclusion ────────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: thinBorder,
                    children: [
                      new Paragraph({
                        spacing: { before: 40, after: 20 },
                        children: [new TextRun({ text: 'CONCLUSION:', bold: true, size: FONT_SIZE })],
                      }),
                      new Paragraph({
                        spacing: { before: 0, after: 40 },
                        children: [new TextRun({ text: fields.conclusion || '', size: FONT_SIZE })],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          new Paragraph({ spacing: { before: 160, after: 0 } }),

          // ── Footer ────────────────────────────────────────────────────────
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 40 },
            children: [new TextRun({ text: 'ISSUED & SIGNED BY:', bold: true, size: FONT_SIZE })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 40 },
            children: [
              new TextRun({ text: 'ALBINA FOR INSPECTION AND CONFORMITY', bold: true, size: 22 }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 30 },
            children: [new TextRun({ text: 'CBL KEY NO.8-125967', size: 16 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: 'EMAIL: albina.inspection@gmail.com', size: 16 })],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `Albina_Certificate_${fields.certificate_number || Date.now()}.docx`);
}

// ─── Report Generator ─────────────────────────────────────────────────────────

export async function generateReport(fields: DocumentFields): Promise<void> {
  const vessel = [fields.vessel_name, fields.voyage_number].filter(Boolean).join(' / ');

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 900, right: 900 },
          },
        },
        children: [

          // ── Title ─────────────────────────────────────────────────────────
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 60 },
            children: [
              new TextRun({
                text: 'INSPECTION REPORT',
                bold: true,
                size: 32,
                underline: { type: UnderlineType.SINGLE },
              }),
            ],
          }),

          // ── Cert No + Report No + Date ────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 50, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: `CERTIFICATE No: ${fields.certificate_number || 'AIC/MTSMA'}`,
                            bold: true,
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: `REPORT NO: ${fields.report_number || ''}`,
                            bold: true,
                            size: FONT_SIZE,
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 25, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        children: [
                          new TextRun({
                            text: 'ORIGINAL',
                            bold: true,
                            size: FONT_SIZE,
                            underline: { type: UnderlineType.SINGLE },
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 25, type: WidthType.PERCENTAGE },
                    borders: noBorder,
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        children: [
                          new TextRun({ text: `DATE: ${fields.date || ''}`, bold: true, size: FONT_SIZE }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          new Paragraph({ spacing: { before: 80, after: 0 } }),

          // ── Applicant + Beneficiary ───────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  multilineCell('APPLICANT:', fields.applicant, 50),
                  multilineCell('BENEFICIARY:', fields.beneficiary, 50),
                ],
              }),
            ],
          }),

          // ── L/C + Inspection ──────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('L/C NUMBER', fields.lc_number, 50),
                  lvCell('DATE OF INSPECTION', fields.inspection_date, 50),
                ],
              }),
            ],
          }),

          // ── Invoice ───────────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('COMMERCIAL INVOICE No', fields.invoice_number, 55),
                  lvCell('AMOUNT', fields.invoice_amount, 45),
                ],
              }),
            ],
          }),

          // ── Containers + Origin ───────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('TOTAL CONTAINERS', fields.total_containers, 50),
                  lvCell('ORIGIN OF GOODS', fields.origin_country, 50),
                ],
              }),
            ],
          }),

          // ── Container Detail Table (rendered only when container list present)
          ...(fields.containers
            ? [
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  layout: TableLayoutType.FIXED,
                  rows: [
                    // Header row
                    new TableRow({
                      children: [
                        cell('CONTAINER NO.', { bold: true, shade: true, width: 40 }),
                        cell('SEAL NO.',      { bold: true, shade: true, width: 40 }),
                        cell('TYPE',          { bold: true, shade: true, width: 20 }),
                      ],
                    }),
                    // One row per container line (format: "CONT / SEAL / TYPE")
                    ...fields.containers
                      .split('\n')
                      .map(line => line.trim())
                      .filter(Boolean)
                      .map(line => {
                        const parts = line.split('/').map(s => s.trim());
                        return new TableRow({
                          children: [
                            cell(parts[0] || ' ', { width: 40 }),
                            cell(parts[1] || ' ', { width: 40 }),
                            cell(parts[2] || ' ', { width: 20 }),
                          ],
                        });
                      }),
                  ],
                }),
              ]
            : []),

          // ── B/L + Vessel ──────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  lvCell('B/L No', fields.bl_number, 38),
                  lvCell("VESSEL'S & VOYAGE NO.", vessel, 62),
                ],
              }),
            ],
          }),

          // ── Weight table ──────────────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  cell('TOTAL GROSS WEIGHT', { bold: true, shade: true, width: 34 }),
                  cell('TOTAL PACKAGES',     { bold: true, shade: true, width: 33 }),
                  cell('TOTAL NET WEIGHT',   { bold: true, shade: true, width: 33 }),
                ],
              }),
              new TableRow({
                children: [
                  cell(fields.gross_weight   || ' ', { width: 34 }),
                  cell(fields.total_packages || ' ', { width: 33 }),
                  cell(fields.net_weight     || ' ', { width: 33 }),
                ],
              }),
            ],
          }),

          new Paragraph({ spacing: { before: 40, after: 0 } }),

          // ── Description of Goods ──────────────────────────────────────────
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: thinBorder,
                    children: [
                      new Paragraph({
                        spacing: { before: 40, after: 20 },
                        children: [
                          new TextRun({ text: 'DESCRIPTION OF GOODS AND/OR SERVICES:', bold: true, size: FONT_SIZE }),
                        ],
                      }),
                      ...((fields.goods_description || ' ')
                        .split(/[\n\r]/)
                        .map(l => clean(l))
                        .filter(Boolean)
                        .slice(0, 12)
                        .map(line => {
                          const sz = adaptSize(line);
                          return new Paragraph({
                            spacing: { before: 0, after: 20 },
                            children: [new TextRun({ text: line, size: sz })],
                          });
                        })),
                      new Paragraph({
                        spacing: { before: 0, after: 40 },
                        children: [new TextRun({ text: '' })],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          new Paragraph({ spacing: { before: 160, after: 0 } }),

          // ── Footer ────────────────────────────────────────────────────────
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 40 },
            children: [new TextRun({ text: 'ISSUED & SIGNED BY:', bold: true, size: FONT_SIZE })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 40 },
            children: [
              new TextRun({ text: 'ALBINA FOR INSPECTION AND CONFORMITY', bold: true, size: 22 }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 30 },
            children: [new TextRun({ text: 'CBL KEY NO.8-125967', size: 16 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: 'EMAIL: albina.inspection@gmail.com', size: 16 })],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `Albina_Report_${fields.certificate_number || Date.now()}.docx`);
}

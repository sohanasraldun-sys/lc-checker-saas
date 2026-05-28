import { useState } from 'react';
import { X, Download, ClipboardCopy, Check } from 'lucide-react';
import type { TradeDocumentAnalysis } from '../lib/analysisService';

interface GenerateFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  analysis: TradeDocumentAnalysis;
  batchName: string;
}

export function GenerateFormModal({ isOpen, onClose, analysis, batchName }: GenerateFormModalProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const af = analysis.company_form_autofill;

  const fields = [
    { key: 'lc_number', label: 'LC Number', value: af.lc_number },
    { key: 'lc_currency', label: 'Currency', value: af.lc_currency },
    { key: 'lc_amount', label: 'LC Amount', value: af.lc_amount },
    { key: 'applicant_name', label: 'Applicant Name', value: af.applicant_name },
    { key: 'applicant_address', label: 'Applicant Address', value: af.applicant_address },
    { key: 'beneficiary_name', label: 'Beneficiary Name', value: af.beneficiary_name },
    { key: 'beneficiary_address', label: 'Beneficiary Address', value: af.beneficiary_address },
    { key: 'port_of_loading', label: 'Port of Loading', value: af.port_of_loading },
    { key: 'port_of_discharge', label: 'Port of Discharge', value: af.port_of_discharge },
    { key: 'latest_shipment_date', label: 'Latest Shipment Date', value: af.latest_shipment_date },
    { key: 'goods_description', label: 'Goods Description', value: af.goods_description },
  ];

  const filledFields = fields.filter(f => f.value);

  const handleCopyField = (key: string, value: string) => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    }).catch(() => {
      // Clipboard API unavailable (non-HTTPS or denied) — silently ignore
    });
  };

  const handleCopyAll = () => {
    const text = filledFields.map(f => `${f.label}: ${f.value}`).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setCopied('all');
      setTimeout(() => setCopied(null), 1500);
    }).catch(() => {
      // Clipboard API unavailable — silently ignore
    });
  };

  const handleDownloadCsv = () => {
    const rows = [
      ['Field', 'Value'],
      ...filledFields.map(f => [f.label, f.value || '']),
    ];
    const csv = rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = `LC_Form_Data_${Date.now()}.csv`;
      a.click();
    } finally {
      // Always revoke to release memory, even if click throws
      URL.revokeObjectURL(url);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        <div className="border-b border-gray-100 px-6 py-5 flex items-center justify-between bg-gradient-to-r from-green-50 to-white">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Generated Form Data</h2>
            <p className="text-sm text-gray-500 mt-0.5">{batchName} · {filledFields.length} fields extracted</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {filledFields.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p>No form fields could be extracted from the provided documents.</p>
              <p className="text-sm mt-2">Make sure a Letter of Credit is included.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filledFields.map(field => (
                <div
                  key={field.key}
                  className="flex items-start justify-between gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100 hover:border-gray-200 transition-colors group"
                >
                  <div className="flex-1 min-w-0">
                    <label className="text-xs text-gray-400 uppercase tracking-wider block mb-1">
                      {field.label}
                    </label>
                    <p className="text-sm text-gray-900 font-medium">{field.value}</p>
                  </div>
                  <button
                    onClick={() => handleCopyField(field.key, field.value!)}
                    className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors opacity-0 group-hover:opacity-100"
                    title="Copy value"
                  >
                    {copied === field.key
                      ? <Check className="w-4 h-4 text-green-600" />
                      : <ClipboardCopy className="w-4 h-4" />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-gray-100 px-6 py-4 bg-gray-50 flex items-center gap-3">
          <button
            onClick={handleCopyAll}
            disabled={filledFields.length === 0}
            className="flex items-center gap-2 px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm"
          >
            {copied === 'all'
              ? <><Check className="w-4 h-4 text-green-600" />Copied!</>
              : <><ClipboardCopy className="w-4 h-4" />Copy All</>}
          </button>
          <button
            onClick={handleDownloadCsv}
            disabled={filledFields.length === 0}
            className="flex items-center gap-2 px-4 py-2 text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm"
          >
            <Download className="w-4 h-4" />
            Download CSV
          </button>
          <button
            onClick={onClose}
            className="ml-auto px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

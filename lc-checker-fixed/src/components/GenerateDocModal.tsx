import { useState, useEffect, useCallback } from 'react';
import {
  X, Download, CheckCircle2, AlertCircle, FileDown,
  ClipboardList, Award, ChevronDown, ChevronUp,
} from 'lucide-react';
import type { TradeDocumentAnalysis } from '../lib/analysisService';
import {
  DocumentFields,
  FIELD_LABELS,
  CERTIFICATE_FIELDS,
  REPORT_FIELDS,
  mergeFields,
  generateCertificate,
  generateReport,
} from '../lib/docGenerator';

type DocType = 'certificate' | 'report';

interface GenerateDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  analysis: TradeDocumentAnalysis | null;
  initialType?: DocType;
}

const FIELD_GROUPS: Record<string, (keyof DocumentFields)[]> = {
  'Document Info': ['certificate_number', 'report_number', 'date', 'inspection_date'],
  'Letter of Credit': ['lc_number', 'lc_issue_date', 'lc_amount'],
  'Parties': ['applicant', 'beneficiary'],
  'Invoice & Shipment': [
    'proforma_invoice_number', 'proforma_invoice_date', 'proforma_invoice_amount',
    'invoice_number', 'invoice_date', 'invoice_amount',
    'bl_number', 'vessel_name', 'voyage_number', 'shipment_date',
  ],
  'Ports & Origin': ['loading_port', 'discharge_port', 'origin_country', 'total_containers', 'containers'],
  'Cargo': ['gross_weight', 'net_weight', 'total_packages', 'marks_numbers', 'goods_description'],
  'Certificate Only': ['conclusion'],
};

function FieldInput({
  fieldKey,
  value,
  onChange,
}: {
  fieldKey: keyof DocumentFields;
  value: string;
  onChange: (key: keyof DocumentFields, v: string) => void;
}) {
  const label = FIELD_LABELS[fieldKey];
  const isTextarea = fieldKey === 'goods_description' || fieldKey === 'conclusion' || fieldKey === 'containers';

  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</label>
      {isTextarea ? (
        <textarea
          rows={3}
          value={value}
          onChange={e => onChange(fieldKey, e.target.value)}
          placeholder={`Enter ${label.toLowerCase()}…`}
          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={e => onChange(fieldKey, e.target.value)}
          placeholder={`Enter ${label.toLowerCase()}…`}
          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      )}
    </div>
  );
}

export function GenerateDocModal({ isOpen, onClose, analysis, initialType = 'certificate' }: GenerateDocModalProps) {
  const [activeType, setActiveType] = useState<DocType>(initialType);
  const [fields, setFields] = useState<DocumentFields>(() => mergeFields(analysis));
  const [generating, setGenerating] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'Document Info': true,
    'Parties': true,
    'Letter of Credit': true,
    'Invoice & Shipment': false,
    'Ports & Origin': false,
    'Cargo': false,
    'Certificate Only': false,
  });

  // Re-merge fields when analysis changes
  useEffect(() => {
    setFields(mergeFields(analysis));
  }, [analysis]);

  useEffect(() => {
    if (isOpen) {
      setSuccess(null);
      setError(null);
    }
  }, [isOpen]);

  const handleFieldChange = useCallback((key: keyof DocumentFields, value: string) => {
    setFields(prev => ({ ...prev, [key]: value }));
  }, []);

  const toggleGroup = (group: string) => {
    setOpenGroups(prev => ({ ...prev, [group]: !prev[group] }));
  };

  const activeFields = activeType === 'certificate' ? CERTIFICATE_FIELDS : REPORT_FIELDS;

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setSuccess(null);
    try {
      if (activeType === 'certificate') {
        await generateCertificate(fields);
        setSuccess('Inspection Certificate generated successfully!');
      } else {
        await generateReport(fields);
        setSuccess('Inspection Report generated successfully!');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const filledCount = activeFields.filter(k => fields[k]?.trim()).length;
  const fillPercent = Math.round((filledCount / activeFields.length) * 100);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col">

        {/* Header */}
        <div className="border-b border-gray-100 px-6 py-5 flex items-start justify-between bg-gradient-to-r from-indigo-50 to-white flex-shrink-0">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Generate Trade Document</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              Albina Inspection &amp; Conformity — auto-filled from extracted fields
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors ml-4"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Type Tabs */}
        <div className="flex border-b border-gray-100 bg-gray-50 flex-shrink-0">
          {(['certificate', 'report'] as DocType[]).map(type => (
            <button
              key={type}
              onClick={() => setActiveType(type)}
              className={`flex items-center gap-2 px-6 py-3 text-sm font-semibold transition-colors border-b-2 ${
                activeType === type
                  ? 'border-indigo-600 text-indigo-700 bg-white'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {type === 'certificate' ? <Award className="w-4 h-4" /> : <ClipboardList className="w-4 h-4" />}
              {type === 'certificate' ? 'Inspection Certificate' : 'Inspection Report'}
            </button>
          ))}
        </div>

        {/* Fill Progress */}
        <div className="px-6 py-3 bg-white border-b border-gray-50 flex items-center gap-3 flex-shrink-0">
          <span className="text-xs text-gray-500 flex-shrink-0">
            {filledCount}/{activeFields.length} fields filled
          </span>
          <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${fillPercent}%`,
                backgroundColor: fillPercent === 100 ? '#16a34a' : fillPercent > 60 ? '#2563eb' : '#d97706',
              }}
            />
          </div>
          <span className="text-xs text-gray-500 flex-shrink-0">{fillPercent}%</span>
          {analysis === null && (
            <span className="text-xs text-amber-600 flex-shrink-0">Run analysis first for auto-fill</span>
          )}
        </div>

        {/* Fields Form */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {success && (
            <div className="mb-4 bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
              <div>
                <p className="font-semibold text-green-800 text-sm">{success}</p>
                <p className="text-green-700 text-xs mt-0.5">The DOCX file has been downloaded to your device.</p>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-4 bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <p className="text-red-700 text-sm">{error}</p>
              <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600 text-xs">Dismiss</button>
            </div>
          )}

          <div className="space-y-3">
            {Object.entries(FIELD_GROUPS).map(([groupName, groupFields]) => {
              const relevantFields = groupFields.filter(f => activeFields.includes(f));
              if (relevantFields.length === 0) return null;

              const isOpen = openGroups[groupName] ?? false;
              const groupFilledCount = relevantFields.filter(k => fields[k]?.trim()).length;

              return (
                <div key={groupName} className="border border-gray-200 rounded-xl overflow-hidden">
                  <button
                    onClick={() => toggleGroup(groupName)}
                    className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-gray-800">{groupName}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        groupFilledCount === relevantFields.length
                          ? 'bg-green-100 text-green-700'
                          : groupFilledCount > 0
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-gray-100 text-gray-500'
                      }`}>
                        {groupFilledCount}/{relevantFields.length}
                      </span>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                  </button>

                  {isOpen && (
                    <div className="px-4 py-4 grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white">
                      {relevantFields.map(fieldKey => (
                        <div key={fieldKey} className={fieldKey === 'goods_description' || fieldKey === 'conclusion' ? 'sm:col-span-2' : ''}>
                          <FieldInput
                            fieldKey={fieldKey}
                            value={fields[fieldKey] ?? ''}
                            onChange={handleFieldChange}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-gray-100 px-6 py-4 bg-gray-50 flex items-center gap-3 flex-shrink-0">
          <div className="text-xs text-gray-400">
            Template: Albina Inspection &amp; Conformity · {activeType === 'certificate' ? 'Certificate' : 'Report'}
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <button
              onClick={onClose}
              className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className={`flex items-center gap-2 px-5 py-2 text-white rounded-lg transition-all font-medium text-sm shadow-sm ${
                activeType === 'certificate'
                  ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400'
                  : 'bg-violet-600 hover:bg-violet-700 disabled:bg-violet-400'
              } disabled:cursor-not-allowed`}
            >
              {generating ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Generating…</>
              ) : (
                <><FileDown className="w-4 h-4" />Download {activeType === 'certificate' ? 'Certificate' : 'Report'} (.docx)</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

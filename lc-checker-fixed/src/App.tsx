import { useState, useCallback, useRef, useEffect } from 'react';
import {
  BookOpen, FileText, Trash2, Play, AlertCircle, CheckCircle2,
  Loader2, WrenchIcon, FormInput, Award, ClipboardList
} from 'lucide-react';
import { UploadZone } from './components/UploadZone';
import { AnalysisModal } from './components/AnalysisModal';
import { GenerateFormModal } from './components/GenerateFormModal';
import { GenerateDocModal } from './components/GenerateDocModal';
import { extractText, mockExtractText } from './lib/extractText';
import type { TradeDocumentAnalysis } from './lib/analysisService';

type DocStatus = 'pending' | 'extracting' | 'extracted' | 'failed';

interface UploadedFile {
  id: string;
  file: File;
  status: DocStatus;
  content?: string;
  error?: string;
  isMock?: boolean;
}

function generateId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function identifyDocumentType(filename: string, content: string): string {
  const f = filename.toLowerCase();
  const c = (content || '').toLowerCase().slice(0, 1500);

  if (f.includes('lc') || f.includes('letter') || f.includes('credit') ||
      c.includes('letter of credit') || c.includes('irrevocable') || c.includes('credit no')) {
    return 'Letter of Credit';
  }
  if (f.includes('invoice') || c.includes('commercial invoice') || c.includes('invoice no') || c.includes('invoice number')) {
    return 'Commercial Invoice';
  }
  if (f.includes('pack') || c.includes('packing list') || c.includes('packing list no')) {
    return 'Packing List';
  }
  if (f.includes('lading') || f.includes('bol') || c.includes('bill of lading') || c.includes('b/l no')) {
    return 'Bill of Lading';
  }
  if (f.includes('origin') || f.includes('coo') || c.includes('certificate of origin') || c.includes('country of origin')) {
    return 'Certificate of Origin';
  }
  return 'Unknown Document';
}

function getDocTypeStyle(type: string) {
  switch (type) {
    case 'Letter of Credit': return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'Commercial Invoice': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Packing List': return 'bg-purple-100 text-purple-800 border-purple-200';
    case 'Bill of Lading': return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Certificate of Origin': return 'bg-cyan-100 text-cyan-800 border-cyan-200';
    default: return 'bg-gray-100 text-gray-700 border-gray-200';
  }
}

function StatusBadge({ status }: { status: DocStatus }) {
  switch (status) {
    case 'pending':
      return <span className="text-xs text-gray-400 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />Queued</span>;
    case 'extracting':
      return <span className="text-xs text-blue-600 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />Extracting…</span>;
    case 'extracted':
      return <span className="text-xs text-green-600 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Ready</span>;
    case 'failed':
      return <span className="text-xs text-red-600 flex items-center gap-1"><AlertCircle className="w-3 h-3" />Failed</span>;
  }
}

export default function App() {
  const [docs, setDocs] = useState<UploadedFile[]>([]);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [docModalType, setDocModalType] = useState<'certificate' | 'report'>('certificate');
  const [lastAnalysis, setLastAnalysis] = useState<TradeDocumentAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const isMounted = useRef(true);
  const extractionQueue = useRef(new Set<string>());

  useEffect(() => {
    return () => {
      isMounted.current = false;
      // Clear the queue on unmount so stale IDs don't block re-mounts
      extractionQueue.current.clear();
    };
  }, []);

  // Trigger extraction for any new pending docs
  useEffect(() => {
    const pending = docs.filter(d => d.status === 'pending' && !extractionQueue.current.has(d.id));

    if (pending.length === 0) return;

    pending.forEach(doc => {
      extractionQueue.current.add(doc.id);

      // Mark as extracting immediately
      setDocs(prev => prev.map(d =>
        d.id === doc.id ? { ...d, status: 'extracting' as DocStatus } : d
      ));

      extractText(doc.file)
        .then(text => {
          if (!isMounted.current) return;
          // Treat empty extraction as a failure — blank content is useless for analysis
          if (!text.trim()) {
            throw new Error('No text could be extracted from this file (it may be image-only or password-protected)');
          }
          console.log(`[Extraction] Success: ${doc.file.name} (${text.length} chars)`);
          setDocs(prev => prev.map(d =>
            d.id === doc.id
              ? { ...d, status: 'extracted' as DocStatus, content: text, error: undefined, isMock: false }
              : d
          ));
        })
        .catch(err => {
          if (!isMounted.current) return;
          console.warn(`[Extraction] Real extraction failed for ${doc.file.name}, using mock fallback:`, err);
          // Fallback to mock extraction
          try {
            const mockText = mockExtractText(doc.file);
            setDocs(prev => prev.map(d =>
              d.id === doc.id
                ? { ...d, status: 'extracted' as DocStatus, content: mockText, isMock: true, error: undefined }
                : d
            ));
          } catch {
            setDocs(prev => prev.map(d =>
              d.id === doc.id
                ? { ...d, status: 'failed' as DocStatus, error: 'Extraction failed and mock fallback unavailable' }
                : d
            ));
          }
        })
        .finally(() => {
          extractionQueue.current.delete(doc.id);
        });
    });
  }, [docs]);

  const handleFileSelect = useCallback((file: File) => {
    setError(null);
    const id = generateId();
    console.log(`[Upload] Adding file: ${file.name} (id: ${id})`);
    setDocs(prev => [...prev, { id, file, status: 'pending' }]);
  }, []);

  const handleRemove = useCallback((id: string) => {
    setDocs(prev => prev.filter(d => d.id !== id));
    extractionQueue.current.delete(id);
  }, []);

  const handleMarkReady = useCallback((id: string) => {
    setDocs(prev => prev.map(d =>
      d.id === id
        ? { ...d, status: 'extracted' as DocStatus, content: mockExtractText(d.file), isMock: true, error: undefined }
        : d
    ));
  }, []);

  const extractedDocs = docs.filter(d => d.status === 'extracted');
  const extractingDocs = docs.filter(d => d.status === 'extracting' || d.status === 'pending');
  const failedDocs = docs.filter(d => d.status === 'failed');

  const canAnalyze = extractedDocs.length > 0 && extractingDocs.length === 0;
  const canGenerateForm = lastAnalysis !== null;

  const analyzeReasons: string[] = [];
  if (docs.length === 0) analyzeReasons.push('No documents uploaded');
  if (extractedDocs.length === 0 && docs.length > 0) analyzeReasons.push('No documents ready yet');
  if (extractingDocs.length > 0) analyzeReasons.push(`${extractingDocs.length} document(s) still processing`);

  const handleAnalyze = () => {
    if (!canAnalyze) return;
    setError(null);
    setShowAnalysis(true);
  };

  const handleCloseAnalysis = () => {
    setShowAnalysis(false);
  };

  const handleAnalysisComplete = (analysis: TradeDocumentAnalysis) => {
    setLastAnalysis(analysis);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-slate-100">
      {/* Header */}
      <header className="bg-white/90 backdrop-blur-sm border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center flex-shrink-0">
            <BookOpen className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 leading-tight">LC Document Checker</h1>
            <p className="text-xs text-gray-500">Upload → Extract → Analyze for discrepancies</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setShowDebug(v => !v)}
              className="text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1 px-2 py-1 rounded hover:bg-gray-100 transition-colors"
            >
              <WrenchIcon className="w-3 h-3" />
              Debug
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Global Error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-red-700 text-sm">Error</p>
              <p className="text-red-600 text-sm">{error}</p>
            </div>
            <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600">✕</button>
          </div>
        )}

        {/* Debug Panel */}
        {showDebug && (
          <div className="bg-gray-900 text-green-400 rounded-xl p-4 font-mono text-xs space-y-1">
            <div className="text-gray-400 mb-2 font-semibold">— DEBUG INFO —</div>
            <div>Total documents: <span className="text-white">{docs.length}</span></div>
            <div>Extracted (ready): <span className="text-green-400">{extractedDocs.length}</span></div>
            <div>Extracting/Pending: <span className="text-yellow-400">{extractingDocs.length}</span></div>
            <div>Failed: <span className="text-red-400">{failedDocs.length}</span></div>
            <div>Can Analyze: <span className={canAnalyze ? 'text-green-400' : 'text-red-400'}>{String(canAnalyze)}</span></div>
            <div>Can Generate Form: <span className={canGenerateForm ? 'text-green-400' : 'text-red-400'}>{String(canGenerateForm)}</span></div>
            {analyzeReasons.length > 0 && (
              <div>Analyze blocked: <span className="text-yellow-400">{analyzeReasons.join('; ')}</span></div>
            )}
            <div className="mt-2 border-t border-gray-700 pt-2">Documents:</div>
            {docs.map(d => (
              <div key={d.id}>
                · {d.file.name} → <span className={
                  d.status === 'extracted' ? 'text-green-400' :
                  d.status === 'failed' ? 'text-red-400' :
                  d.status === 'extracting' ? 'text-blue-400' : 'text-gray-400'
                }>{d.status}</span>
                {d.content && <span className="text-gray-500"> ({d.content.length.toLocaleString()} chars{d.isMock ? ' · MOCK' : ''})</span>}
                {d.error && <span className="text-red-400"> [{d.error}]</span>}
              </div>
            ))}
          </div>
        )}

        {/* Workflow Steps Banner */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {[
              { num: 1, label: 'Upload', done: docs.length > 0 },
              { num: 2, label: 'Extract', done: extractedDocs.length > 0, active: extractingDocs.length > 0 },
              { num: 3, label: 'Analyze', done: lastAnalysis !== null, active: false },
              { num: 4, label: 'Generate Form', done: false, active: canGenerateForm },
            ].map((step, i, arr) => (
              <div key={step.num} className="flex items-center gap-2">
                <div className={`flex items-center gap-2 ${step.done ? 'text-green-600' : step.active ? 'text-blue-600' : 'text-gray-400'}`}>
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
                    step.done ? 'bg-green-600 border-green-600 text-white' :
                    step.active ? 'bg-blue-50 border-blue-500 text-blue-600' :
                    'bg-gray-50 border-gray-300 text-gray-400'
                  }`}>
                    {step.done ? '✓' : step.num}
                  </div>
                  <span className="text-sm font-medium">{step.label}</span>
                </div>
                {i < arr.length - 1 && <div className="w-6 h-px bg-gray-200 hidden sm:block" />}
              </div>
            ))}
          </div>
        </div>

        {/* Upload Zone */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h2 className="text-base font-semibold text-gray-900 mb-4">Upload Trade Documents</h2>
          <UploadZone onFileSelect={handleFileSelect} />
        </div>

        {/* Document List */}
        {docs.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-gray-900">
                Documents ({docs.length})
              </h2>
              <div className="flex items-center gap-3 text-sm">
                {extractedDocs.length > 0 && (
                  <span className="text-green-600 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    {extractedDocs.length} ready
                  </span>
                )}
                {extractingDocs.length > 0 && (
                  <span className="text-blue-600 flex items-center gap-1">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {extractingDocs.length} processing
                  </span>
                )}
                {failedDocs.length > 0 && (
                  <span className="text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-4 h-4" />
                    {failedDocs.length} failed
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {docs.map(doc => {
                const docType = identifyDocumentType(doc.file.name, doc.content || '');
                return (
                  <div
                    key={doc.id}
                    className={`rounded-xl border p-4 flex items-center justify-between gap-3 transition-colors ${
                      doc.status === 'failed' ? 'border-red-200 bg-red-50' :
                      doc.status === 'extracting' ? 'border-blue-200 bg-blue-50' :
                      doc.status === 'extracted' ? 'border-green-200 bg-green-50/50' :
                      'border-gray-200 bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        doc.status === 'extracted' ? 'bg-green-100' :
                        doc.status === 'failed' ? 'bg-red-100' :
                        'bg-gray-100'
                      }`}>
                        <FileText className={`w-4 h-4 ${
                          doc.status === 'extracted' ? 'text-green-600' :
                          doc.status === 'failed' ? 'text-red-600' :
                          'text-gray-500'
                        }`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-900 truncate">{doc.file.name}</p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${getDocTypeStyle(docType)}`}>
                            {docType}
                          </span>
                          <StatusBadge status={doc.status} />
                          {doc.content && (
                            <span className="text-xs text-gray-400">
                              {doc.content.length.toLocaleString()} chars
                              {doc.isMock && <span className="ml-1 text-amber-500">(mock)</span>}
                            </span>
                          )}
                        </div>
                        {doc.error && (
                          <p className="text-xs text-red-600 mt-1">{doc.error}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      {doc.status === 'failed' && (
                        <button
                          onClick={() => handleMarkReady(doc.id)}
                          className="text-xs text-amber-700 bg-amber-100 hover:bg-amber-200 border border-amber-200 px-2 py-1 rounded-lg transition-colors font-medium"
                          title="Use mock content to mark as ready"
                        >
                          Mark Ready (Mock)
                        </button>
                      )}
                      <button
                        onClick={() => handleRemove(doc.id)}
                        className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Remove document"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 pt-5 border-t border-gray-100 flex items-center justify-between gap-3 flex-wrap">
              <div className="text-sm text-gray-500">
                {canAnalyze
                  ? `${extractedDocs.length} document${extractedDocs.length !== 1 ? 's' : ''} ready for analysis`
                  : analyzeReasons[0] || 'Upload documents to begin'}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {/* Generate Form Button */}
                {canGenerateForm && (
                  <button
                    onClick={() => setShowForm(true)}
                    className="flex items-center gap-2 px-4 py-2.5 text-white bg-green-600 rounded-xl hover:bg-green-700 transition-all font-medium text-sm shadow-sm"
                  >
                    <FormInput className="w-4 h-4" />
                    Generate Form
                  </button>
                )}

                {/* Generate Certificate Button */}
                <button
                  onClick={() => { setDocModalType('certificate'); setShowDocModal(true); }}
                  className="flex items-center gap-2 px-4 py-2.5 text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-all font-medium text-sm shadow-sm"
                >
                  <Award className="w-4 h-4" />
                  Certificate
                </button>

                {/* Generate Report Button */}
                <button
                  onClick={() => { setDocModalType('report'); setShowDocModal(true); }}
                  className="flex items-center gap-2 px-4 py-2.5 text-white bg-violet-600 rounded-xl hover:bg-violet-700 transition-all font-medium text-sm shadow-sm"
                >
                  <ClipboardList className="w-4 h-4" />
                  Report
                </button>

                {/* Analyze Button */}
                <button
                  onClick={handleAnalyze}
                  disabled={!canAnalyze}
                  className="flex items-center gap-2 px-5 py-2.5 text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all font-medium text-sm shadow-sm"
                  title={!canAnalyze ? analyzeReasons.join('; ') : undefined}
                >
                  {extractingDocs.length > 0 ? (
                    <><Loader2 className="w-4 h-4 animate-spin" />Waiting for extraction…</>
                  ) : (
                    <><Play className="w-4 h-4" />Analyze Documents</>
                  )}
                </button>
              </div>
            </div>

            {/* Why is Analyze disabled */}
            {!canAnalyze && docs.length > 0 && analyzeReasons.length > 0 && (
              <div className="mt-3 text-xs text-gray-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Analyze disabled: {analyzeReasons.join(' · ')}
              </div>
            )}

            {/* Last Analysis Status */}
            {lastAnalysis && (
              <div className="mt-3 bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-2 text-sm text-green-700 flex-wrap">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>Analysis complete — {lastAnalysis.discrepancies.length} discrepancies found. Use Certificate or Report buttons to generate DOCX files.</span>
                <button
                  onClick={() => setShowAnalysis(true)}
                  className="ml-auto text-xs text-green-600 hover:text-green-800 underline underline-offset-2"
                >
                  View results
                </button>
              </div>
            )}
          </div>
        )}

        {/* Empty State */}
        {docs.length === 0 && (
          <div className="text-center py-8 text-gray-400 text-sm">
            <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-20" />
            <p>Upload your trade documents above to get started.</p>
            <p className="mt-1 text-xs text-gray-400">Supported: Letter of Credit, Commercial Invoice, Packing List, Bill of Lading, Certificate of Origin</p>
          </div>
        )}
      </main>

      {/* Modals */}
      {showAnalysis && extractedDocs.length > 0 && (
        <AnalysisModal
          isOpen={showAnalysis}
          onClose={handleCloseAnalysis}
          documents={extractedDocs
            .filter(d => d.content)
            .map(d => ({ name: d.file.name, content: d.content! }))}
          batchName={`Trade Documents — ${new Date().toLocaleDateString()}`}
          onAnalysisComplete={handleAnalysisComplete}
        />
      )}

      {showForm && lastAnalysis && (
        <GenerateFormModal
          isOpen={showForm}
          onClose={() => setShowForm(false)}
          analysis={lastAnalysis}
          batchName={`Trade Documents — ${new Date().toLocaleDateString()}`}
        />
      )}

      {showDocModal && (
        <GenerateDocModal
          isOpen={showDocModal}
          onClose={() => setShowDocModal(false)}
          analysis={lastAnalysis}
          initialType={docModalType}
        />
      )}
    </div>
  );
}

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  X, Download, Copy, Check, AlertTriangle, AlertCircle,
  CheckCircle, Info, RefreshCw, FileText, Sparkles, Cpu,
} from 'lucide-react';
import {
  analyzeDocumentsLocally,
  analyzeWithAI,
  TradeDocumentAnalysis,
  Discrepancy,
  Match,
} from '../lib/analysisService';
import { generatePdfReport } from '../lib/pdfExport';

interface DocumentData { name: string; content: string; }

interface AnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: DocumentData[];
  batchName: string;
  onAnalysisComplete?: (analysis: TradeDocumentAnalysis) => void;
}

type AnalysisStatus = 'idle' | 'loading' | 'success' | 'error';
type LoadingPhase  = 'extracting' | 'ai' | 'local' | null;

export function AnalysisModal({
  isOpen, onClose, documents, batchName, onAnalysisComplete,
}: AnalysisModalProps) {
  const [analysis,     setAnalysis]     = useState<TradeDocumentAnalysis | null>(null);
  const [status,       setStatus]       = useState<AnalysisStatus>('idle');
  const [error,        setError]        = useState<string | null>(null);
  const [phase,        setPhase]        = useState<LoadingPhase>(null);
  const [aiWarning,    setAiWarning]    = useState<string | null>(null);
  const [copied,       setCopied]       = useState(false);
  const isMounted = useRef(true);

  // Reset isMounted on every open so it is accurate if the modal is
  // closed and re-opened without unmounting (e.g. kept in the DOM tree).
  useEffect(() => {
    if (isOpen) {
      isMounted.current = true;
    }
    return () => {
      // Only mark unmounted on true unmount, not on every isOpen change.
    };
  }, [isOpen]);

  useEffect(() => {
    return () => { isMounted.current = false; };
  }, []);

  // Reset when modal opens with new documents
  useEffect(() => {
    if (isOpen && documents.length > 0) {
      setAnalysis(null);
      setError(null);
      setAiWarning(null);
      setStatus('idle');
      setPhase(null);
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const performAnalysis = useCallback(async () => {
    if (!isMounted.current) return;
    setStatus('loading');
    setError(null);
    setAiWarning(null);

    // Small delay so the loading spinner renders before heavy work
    await new Promise(r => setTimeout(r, 400));
    if (!isMounted.current) return;

    let result: TradeDocumentAnalysis | undefined;

    // ── Path A: AI-powered analysis via Gemini (server-side key) ───────────
    try {
      setPhase('ai');
      result = await analyzeWithAI(documents);
      if (!isMounted.current) return;
    } catch (aiErr) {
      // AI failed — transparently fall back to local, surface a soft warning
      if (!isMounted.current) return;
      const aiMsg = aiErr instanceof Error ? aiErr.message : 'AI analysis unavailable';
      setAiWarning(`AI analysis unavailable (${aiMsg}) — showing local analysis.`);
      setPhase('local');
      try {
        result = analyzeDocumentsLocally(documents);
      } catch (localErr) {
        if (!isMounted.current) return;
        setError(localErr instanceof Error ? localErr.message : 'Analysis failed');
        setStatus('error');
        setPhase(null);
        return;
      }
    }

    if (!isMounted.current) return;
    if (!result) {
      setError('Analysis produced no result. Please try again.');
      setStatus('error');
      setPhase(null);
      return;
    }
    setAnalysis(result);
    setStatus('success');
    setPhase(null);
    onAnalysisComplete?.(result);
  }, [documents, onAnalysisComplete]);

  // Auto-start analysis when idle — placed AFTER performAnalysis definition
  useEffect(() => {
    if (isOpen && status === 'idle' && documents.length > 0) {
      performAnalysis();
    }
  }, [isOpen, status, performAnalysis]);

  // ── Identical retry handler — same as original ───────────────────────────
  const handleRetry = useCallback(() => { setStatus('idle'); }, []);

  const handleExport = useCallback(async () => {
    if (!analysis) return;
    try {
      await generatePdfReport(`Trade Document Analysis - ${batchName}`, analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  }, [analysis, batchName]);

  const handleCopy = useCallback(() => {
    if (!analysis) return;
    navigator.clipboard.writeText(JSON.stringify(analysis, null, 2)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      // Clipboard unavailable — silently ignore
    });
  }, [analysis]);

  // ── Icon helpers — identical to original ─────────────────────────────────
  const getSeverityIcon = (severity: Discrepancy['severity']) => {
    switch (severity) {
      case 'critical': return <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />;
      case 'warning':  return <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />;
      case 'info':     return <Info className="w-5 h-5 text-blue-500 flex-shrink-0" />;
    }
  };

  const getSeverityBg = (severity: Discrepancy['severity']) => {
    switch (severity) {
      case 'critical': return 'bg-red-50 border-red-200';
      case 'warning':  return 'bg-amber-50 border-amber-200';
      case 'info':     return 'bg-blue-50 border-blue-200';
    }
  };

  const getMatchIcon = (s: Match['status']) => {
    switch (s) {
      case 'match':    return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'mismatch': return <AlertCircle className="w-4 h-4 text-red-600" />;
      case 'missing':  return <Info className="w-4 h-4 text-gray-400" />;
    }
  };

  if (!isOpen) return null;

  // ── Loading phase label ───────────────────────────────────────────────────
  const phaseLabel = phase === 'ai'
    ? 'Running AI analysis…'
    : phase === 'local'
    ? 'Running local analysis…'
    : 'Analysing documents…';

  const phaseSubLabel = phase === 'ai'
    ? 'Sending documents to AI for deep discrepancy check'
    : 'Extracting fields and checking for discrepancies';

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="border-b border-gray-100 px-6 py-5 flex items-center justify-between bg-gradient-to-r from-blue-50 to-white">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-gray-900">Trade Document Analysis</h2>
              {analysis?.ai_powered && (
                <span className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200">
                  <Sparkles className="w-3 h-3" />AI
                </span>
              )}
              {analysis && !analysis.ai_powered && (
                <span className="flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">
                  <Cpu className="w-3 h-3" />Local
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              {batchName} · {documents.length} document{documents.length !== 1 ? 's' : ''}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Content ────────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto p-6">

          {/* AI warning (soft fallback notice) */}
          {aiWarning && status === 'success' && (
            <div className="mb-4 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-sm text-amber-800">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{aiWarning}</span>
            </div>
          )}

          {/* ── Loading ── */}
          {status === 'loading' && (
            <div className="flex flex-col items-center justify-center h-64">
              <div className="w-14 h-14 rounded-full border-4 border-blue-100 border-t-blue-600 animate-spin mb-5" />
              <p className="text-gray-700 font-medium text-lg">{phaseLabel}</p>
              <p className="text-sm text-gray-500 mt-2">{phaseSubLabel}</p>
              {phase === 'ai' && (
                <p className="text-xs text-gray-400 mt-3 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  AI-powered analysis active — this may take up to 30 seconds
                </p>
              )}
            </div>
          )}

          {/* ── Error ── */}
          {status === 'error' && (
            <div className="flex flex-col items-center justify-center h-64">
              <AlertCircle className="w-14 h-14 text-red-500 mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">Analysis Failed</h3>
              <p className="text-gray-500 text-center max-w-sm mb-5">{error}</p>
              <button
                onClick={handleRetry}
                className="flex items-center gap-2 px-5 py-2.5 text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Try Again
              </button>
            </div>
          )}

          {/* ── Success ── */}
          {status === 'success' && analysis && (
            <div className="space-y-6">

              {/* Summary */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-5">
                <h3 className="font-semibold text-gray-900 mb-2">Summary</h3>
                <p className="text-gray-700 text-sm leading-relaxed">{analysis.summary}</p>
                <div className="flex gap-4 mt-4">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-red-600">
                      {analysis.discrepancies.filter(d => d.severity === 'critical').length}
                    </div>
                    <div className="text-xs text-gray-500">Critical</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-amber-600">
                      {analysis.discrepancies.filter(d => d.severity === 'warning').length}
                    </div>
                    <div className="text-xs text-gray-500">Warnings</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-blue-600">
                      {analysis.matches.filter(m => m.status === 'match').length}
                    </div>
                    <div className="text-xs text-gray-500">Matches</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-gray-600">
                      {analysis.missing_documents.length}
                    </div>
                    <div className="text-xs text-gray-500">Missing Docs</div>
                  </div>
                </div>
              </div>

              {/* Discrepancies */}
              {analysis.discrepancies.length > 0 && (
                <div>
                  <h3 className="font-semibold text-gray-900 mb-3">
                    Discrepancies ({analysis.discrepancies.length})
                  </h3>
                  <div className="space-y-3">
                    {analysis.discrepancies.map((d, i) => (
                      <div key={i} className={`border rounded-xl p-4 ${getSeverityBg(d.severity)}`}>
                        <div className="flex items-start gap-3">
                          {getSeverityIcon(d.severity)}
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="font-semibold text-gray-900 text-sm capitalize">
                                {d.type.replace(/_/g, ' ')}
                              </span>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${
                                d.severity === 'critical' ? 'bg-red-100 text-red-700' :
                                d.severity === 'warning'  ? 'bg-amber-100 text-amber-700' :
                                'bg-blue-100 text-blue-700'
                              }`}>
                                {d.severity}
                              </span>
                              {d.ucp_rule && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
                                  {d.ucp_rule}
                                </span>
                              )}
                            </div>
                            <p className="text-gray-700 text-sm">{d.description}</p>
                            {d.lc_reference && (
                              <p className="text-xs text-gray-500 mt-1.5">
                                <span className="font-medium">LC:</span> {d.lc_reference}
                              </p>
                            )}
                            {d.document_reference && (
                              <p className="text-xs text-gray-500">
                                <span className="font-medium">Document:</span> {d.document_reference}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Field Comparisons — identical table structure as original */}
              {analysis.matches.length > 0 && (
                <div>
                  <h3 className="font-semibold text-gray-900 mb-3">
                    Field Comparisons ({analysis.matches.length})
                  </h3>
                  <div className="border border-gray-200 rounded-xl overflow-hidden overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Field</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">LC Value</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Document</th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Doc Value</th>
                          <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {analysis.matches.map((m, i) => (
                          <tr key={i} className={m.status === 'mismatch' ? 'bg-red-50' : ''}>
                            <td className="px-4 py-3 font-medium text-gray-900">{m.field}</td>
                            <td className="px-4 py-3 text-gray-700">{m.lc_value}</td>
                            <td className="px-4 py-3 text-gray-600 text-xs">{m.document_type}</td>
                            <td className="px-4 py-3 text-gray-700">{m.document_value}</td>
                            <td className="px-4 py-3 flex justify-center">{getMatchIcon(m.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Confidence Scores — new section, only shown if data present */}
              {analysis.field_confidence && analysis.field_confidence.length > 0 && (
                <details className="group">
                  <summary className="cursor-pointer list-none">
                    <div className="flex items-center justify-between border border-gray-200 rounded-xl p-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-violet-400" />
                        <span className="font-medium text-gray-700 text-sm">
                          Field Confidence Scores ({analysis.field_confidence.length} fields)
                        </span>
                      </div>
                      <span className="text-gray-400 text-xs group-open:rotate-180 transition-transform inline-block">▼</span>
                    </div>
                  </summary>
                  <div className="mt-2 border border-gray-200 rounded-xl overflow-hidden">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
                      {analysis.field_confidence
                        .slice()
                        .sort((a, b) => b.confidence - a.confidence)
                        .map((fc, i) => (
                          <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                            <div className="flex-1 min-w-0">
                              <span className="text-xs text-gray-400 block">{fc.source}</span>
                              <span className="text-gray-800 font-medium truncate block">{fc.field.replace(/^[^.]+\./, '')}</span>
                              <span className="text-gray-500 text-xs truncate block">{fc.value}</span>
                            </div>
                            <div className="flex-shrink-0 text-right">
                              <div
                                className="text-xs font-bold"
                                style={{ color: fc.confidence >= 0.85 ? '#16a34a' : fc.confidence >= 0.65 ? '#d97706' : '#dc2626' }}
                              >
                                {Math.round(fc.confidence * 100)}%
                              </div>
                              <div className="w-12 h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${fc.confidence * 100}%`,
                                    backgroundColor: fc.confidence >= 0.85 ? '#16a34a' : fc.confidence >= 0.65 ? '#d97706' : '#dc2626',
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </details>
              )}

              {/* Missing Documents */}
              {analysis.missing_documents.length > 0 && (
                <div>
                  <h3 className="font-semibold text-gray-900 mb-3">
                    Missing Documents ({analysis.missing_documents.length})
                  </h3>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                    <ul className="space-y-2">
                      {analysis.missing_documents.map((doc, i) => (
                        <li key={i} className="flex items-center gap-2 text-amber-800 text-sm">
                          <Info className="w-4 h-4 flex-shrink-0" />{doc}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Form Autofill */}
              {analysis.company_form_autofill &&
               Object.values(analysis.company_form_autofill).some(v => v) && (
                <div>
                  <h3 className="font-semibold text-gray-900 mb-3">Form Autofill Values</h3>
                  <div className="bg-green-50 border border-green-200 rounded-xl p-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {Object.entries(analysis.company_form_autofill).map(([key, value]) =>
                        value ? (
                          <div key={key} className="bg-white rounded-lg p-3 border border-green-100">
                            <label className="text-xs text-gray-400 uppercase tracking-wider block mb-1">
                              {key.replace(/_/g, ' ')}
                            </label>
                            <p className="text-sm text-gray-900 font-medium">{value}</p>
                          </div>
                        ) : null
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* All Clear */}
              {analysis.discrepancies.length === 0 && analysis.matches.length === 0 && analysis.missing_documents.length === 0 && (
                <div className="text-center py-10">
                  <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">All Checks Passed</h3>
                  <p className="text-gray-500">No discrepancies found. Documents appear compliant.</p>
                </div>
              )}

              {/* Raw Extracted Fields — identical to original */}
              {analysis.extracted_fields && (
                <details className="group">
                  <summary className="cursor-pointer list-none">
                    <div className="flex items-center justify-between border border-gray-200 rounded-xl p-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-gray-400" />
                        <span className="font-medium text-gray-700 text-sm">Extracted Fields (Raw)</span>
                      </div>
                      <span className="text-gray-400 text-xs group-open:rotate-180 transition-transform inline-block">▼</span>
                    </div>
                  </summary>
                  <div className="mt-2 bg-gray-900 rounded-xl p-4 overflow-x-auto">
                    <pre className="text-xs text-green-400 whitespace-pre-wrap font-mono">
                      {JSON.stringify(analysis.extracted_fields, null, 2)}
                    </pre>
                  </div>
                </details>
              )}

            </div>
          )}
        </div>

        {/* ── Footer — identical button layout as original ──────────────── */}
        <div className="border-t border-gray-100 px-6 py-4 bg-gray-50 flex items-center gap-3">
          <button
            onClick={handleCopy}
            disabled={!analysis || status !== 'success'}
            className="flex items-center gap-2 px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm"
          >
            {copied ? <><Check className="w-4 h-4" />Copied!</> : <><Copy className="w-4 h-4" />Copy JSON</>}
          </button>
          <button
            onClick={handleExport}
            disabled={!analysis || status !== 'success'}
            className="flex items-center gap-2 px-4 py-2 text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm"
          >
            <Download className="w-4 h-4" />
            Export PDF Report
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

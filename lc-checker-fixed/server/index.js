import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// ─── Body parsing ────────────────────────────────────────────────────────────
// 10 MB is more than enough for extracted text; 20 MB was excessive and
// increases memory pressure on every request.
app.use(express.json({ limit: '10mb' }));

// ─── Security headers (minimal, no extra deps) ───────────────────────────────
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

// ─── Gemini configuration ────────────────────────────────────────────────────

const GEMINI_MODEL   = 'gemini-2.0-flash';
const GEMINI_URL     = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const GEMINI_TIMEOUT = 60_000; // 60 s per-request hard limit

// Max characters per document and total payload sent to Gemini.
// Prevents runaway memory use and excessively large prompts.
const MAX_DOC_CHARS   = 50_000;
const MAX_TOTAL_CHARS = 150_000;
const MAX_DOCUMENTS   = 10;

/**
 * Read the Gemini API key fresh on every call so that changes to
 * the Replit secret take effect without restarting the server.
 */
function getGeminiKey() {
  return process.env.GEMINI_API_KEY ?? null;
}

// ─── /api/health ─────────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status:         'ok',
    uptime_seconds: Math.floor(process.uptime()),
    timestamp:      new Date().toISOString(),
    env:            process.env.NODE_ENV ?? 'development',
    gemini_model:   GEMINI_MODEL,
    gemini_key_set: getGeminiKey() !== null,
  });
});

// ─── /api/analyze ────────────────────────────────────────────────────────────

app.post('/api/analyze', async (req, res) => {
  // Per-request key read — no module-level cache
  const GEMINI_KEY = getGeminiKey();
  if (!GEMINI_KEY) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not set. Add it to Replit Secrets and restart.',
    });
  }

  const { documents } = req.body;

  // ── Input validation ──────────────────────────────────────────────────────
  if (!Array.isArray(documents) || documents.length === 0) {
    return res.status(400).json({ error: 'No documents provided' });
  }
  if (documents.length > MAX_DOCUMENTS) {
    return res.status(400).json({ error: `Too many documents. Maximum is ${MAX_DOCUMENTS}.` });
  }

  // Validate each document object shape and types
  for (let i = 0; i < documents.length; i++) {
    const d = documents[i];
    if (typeof d !== 'object' || d === null) {
      return res.status(400).json({ error: `Document at index ${i} is not an object` });
    }
    if (typeof d.name !== 'string' || !d.name.trim()) {
      return res.status(400).json({ error: `Document at index ${i} is missing a name` });
    }
    if (typeof d.content !== 'string') {
      return res.status(400).json({ error: `Document at index ${i} has invalid content` });
    }
  }

  // Truncate individual documents and check total size
  const truncatedDocs = documents.map(d => ({
    name:    d.name.slice(0, 200),
    content: d.content.slice(0, MAX_DOC_CHARS),
  }));

  const totalChars = truncatedDocs.reduce((sum, d) => sum + d.content.length, 0);
  if (totalChars === 0) {
    return res.status(400).json({ error: 'All documents are empty after processing' });
  }
  if (totalChars > MAX_TOTAL_CHARS) {
    console.warn(`[Analyze] Total chars ${totalChars} exceeds ${MAX_TOTAL_CHARS} — truncating`);
  }

  const docText = truncatedDocs
    .map(d => `=== DOCUMENT: ${d.name} ===\n${d.content}`)
    .join('\n\n---\n\n');

  const prompt = `You are a trade finance expert specializing in Letters of Credit (LC) under UCP 600.
Analyze the following trade documents and return a JSON object. Return ONLY raw JSON — no markdown, no code fences, no explanation.

Return this exact structure:
{
  "extracted_fields": {
    "letter_of_credit": {
      "lc_number": string|null, "issue_date": string|null, "expiry_date": string|null,
      "applicant": string|null, "beneficiary": string|null, "currency": string|null,
      "amount": string|null, "latest_shipment_date": string|null,
      "port_of_loading": string|null, "port_of_discharge": string|null,
      "goods_description": string|null, "quantity": string|null, "unit_price": string|null,
      "incoterms": string|null, "payment_terms": string|null
    },
    "commercial_invoice": {
      "invoice_number": string|null, "invoice_date": string|null,
      "seller": string|null, "buyer": string|null, "currency": string|null,
      "total_amount": string|null, "goods_description": string|null,
      "quantity": string|null, "unit_price": string|null, "incoterms": string|null
    },
    "packing_list": {
      "packing_list_number": string|null, "date": string|null,
      "total_packages": string|null, "total_gross_weight": string|null,
      "total_net_weight": string|null, "goods_description": string|null
    },
    "bill_of_lading": {
      "bl_number": string|null, "issue_date": string|null, "shipper": string|null,
      "consignee": string|null, "vessel_name": string|null, "voyage_number": string|null,
      "port_of_loading": string|null, "port_of_discharge": string|null,
      "shipment_date": string|null, "goods_description": string|null,
      "total_packages": string|null, "gross_weight": string|null,
      "containers": [{"container_no": string, "seal_no": string|null, "type": string|null}]
    },
    "certificate_of_origin": {
      "certificate_number": string|null, "issue_date": string|null,
      "country_of_origin": string|null, "goods_description": string|null
    },
    "proforma_invoice": {
      "invoice_number": string|null, "invoice_date": string|null,
      "seller": string|null, "buyer": string|null,
      "currency": string|null, "total_amount": string|null,
      "goods_description": string|null, "quantity": string|null,
      "unit_price": string|null, "incoterms": string|null
    }
  },
  "field_confidence": [
    { "field": string, "value": string, "confidence": number, "source": string }
  ],
  "matches": [
    {
      "field": string, "lc_value": string,
      "document_type": string, "document_value": string,
      "status": "match" | "mismatch" | "missing"
    }
  ],
  "discrepancies": [
    {
      "type": string, "severity": "critical" | "warning" | "info",
      "description": string, "lc_reference": string|null,
      "document_reference": string|null, "ucp_rule": string|null
    }
  ],
  "missing_documents": [string],
  "company_form_autofill": {
    "applicant_name": string|null, "applicant_address": string|null,
    "beneficiary_name": string|null, "beneficiary_address": string|null,
    "lc_number": string|null, "lc_amount": string|null, "lc_currency": string|null,
    "latest_shipment_date": string|null, "port_of_loading": string|null,
    "port_of_discharge": string|null, "goods_description": string|null
  },
  "summary": string
}

EXTRACTION RULES (strictly follow):
1. The Letter of Credit is the PRIMARY SOURCE OF TRUTH. Extract LC fields from the LC document only. Never copy LC Number, LC Amount, Applicant, or Beneficiary from other documents.
2. Field source ownership — extract each field ONLY from its owning document:
   - letter_of_credit.*      → from the LC document only
   - proforma_invoice.*      → from the Proforma Invoice only (titled "PROFORMA INVOICE" or "P/I", dated before commercial invoice, referenced in LC as "as per proforma invoice no. XYZ"); if no standalone proforma document exists, extract proforma number/date from any reference inside the LC text
   - commercial_invoice.*    → from the Commercial Invoice only
   - bill_of_lading.*        → from the Bill of Lading only
   - packing_list.*          → from the Packing List only
3. Extract ONLY clean, atomic values per field:
   - One value per field — never concatenate multiple occurrences
   - Strip ALL: symbols (#, ", ', *), extra commas, trailing noise, LC-reference text
   - Dates → format as found in the document (e.g., "15 March 2025" or "2025-03-15")
   - Amounts → plain decimal number only (e.g., "500000.00"), currency goes in the "currency" field
   - If multiple matches for a field exist in a document → take only the FIRST valid structured match after the label
4. For "matches": compare each key field across documents using the LC as baseline (LC vs invoice, LC vs B/L, etc.). Mark each as "match", "mismatch", or "missing".
5. For "discrepancies": flag mismatches, missing required docs, date violations, amount overages per UCP 600.
6. For "field_confidence": score 0.0–1.0 per extracted value.
7. For "missing_documents": list any document types referenced in the LC but not provided.
8. Keep "summary" to 2–3 concise sentences.
9. Omit null/empty fields entirely from the output.
10. Return ONLY the JSON — no markdown, no code fences, no explanation.

DOCUMENTS:
${docText}`;

  // AbortController gives us a hard timeout on the fetch
  const controller = new AbortController();
  const timeoutId  = setTimeout(() => controller.abort(), GEMINI_TIMEOUT);

  try {
    let geminiRes;
    try {
      geminiRes = await fetch(`${GEMINI_URL}?key=${GEMINI_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
        }),
      });
    } catch (fetchErr) {
      if (fetchErr.name === 'AbortError') {
        console.error(`[Gemini] Request timed out after ${GEMINI_TIMEOUT / 1000}s`);
        return res.status(504).json({ error: 'Gemini API request timed out. Please try again.' });
      }
      throw fetchErr;
    } finally {
      clearTimeout(timeoutId);
    }

    // ── Non-2xx from Gemini ──────────────────────────────────────────────────
    if (!geminiRes.ok) {
      let errBody = '';
      try { errBody = await geminiRes.text(); } catch { /* ignore */ }

      let errMessage = `Gemini API error (HTTP ${geminiRes.status})`;
      try {
        const parsed = JSON.parse(errBody);
        const msg = parsed?.error?.message;
        if (msg) errMessage += `: ${msg}`;
      } catch { /* body was not JSON */ }

      console.error(`[Gemini] HTTP ${geminiRes.status}:`, errBody.slice(0, 400));
      return res.status(502).json({ error: errMessage });
    }

    // ── Parse Gemini response body ────────────────────────────────────────────
    let geminiData;
    try {
      geminiData = await geminiRes.json();
    } catch {
      console.error('[Gemini] Response body is not valid JSON');
      return res.status(502).json({ error: 'Gemini returned an unreadable response. Please try again.' });
    }

    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!rawText) {
      console.error('[Gemini] Empty candidate text. Full response:', JSON.stringify(geminiData).slice(0, 400));
      return res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
    }

    // Strip markdown fences, then extract the JSON object by finding
    // the outermost { ... } — handles preamble text and trailing commentary
    // that Gemini occasionally emits despite being told not to.
    const stripped = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();

    const firstBrace = stripped.indexOf('{');
    const lastBrace  = stripped.lastIndexOf('}');
    const cleaned = (firstBrace !== -1 && lastBrace > firstBrace)
      ? stripped.slice(firstBrace, lastBrace + 1)
      : stripped;

    let analysis;
    try {
      analysis = JSON.parse(cleaned);
    } catch (parseErr) {
      console.error('[Gemini] JSON parse failed. Raw text:', rawText.slice(0, 500));
      return res.status(502).json({ error: 'AI returned invalid JSON — please try again.' });
    }

    // ── Structural validation ─────────────────────────────────────────────────
    if (
      !analysis ||
      typeof analysis !== 'object' ||
      !analysis.extracted_fields ||
      !Array.isArray(analysis.discrepancies) ||
      !Array.isArray(analysis.missing_documents)
    ) {
      console.error('[Gemini] Response missing required fields:', Object.keys(analysis || {}));
      return res.status(502).json({ error: 'AI response is missing required fields. Please try again.' });
    }

    // Ensure matches array exists (sometimes omitted when empty)
    if (!Array.isArray(analysis.matches)) {
      analysis.matches = [];
    }

    return res.json({
      analysis: { ...analysis, ai_powered: true, analysis_source: 'ai' },
    });

  } catch (err) {
    console.error('[Gemini] Unexpected server error:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected server error',
    });
  }
});

// ─── Frontend serving ─────────────────────────────────────────────────────────

const viteProxy = createProxyMiddleware({
  target: 'http://localhost:5173',
  changeOrigin: true,
  ws: true,
});

if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(__dirname, '..', 'dist');
  app.use(express.static(distPath));
  // Only match non-API routes for SPA fallback — prevents masking 404s on /api/*
  app.get(/^(?!\/api).*$/, (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
} else {
  app.use('/', viteProxy);
}

// ─── Start HTTP server ────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || '5000', 10);
const httpServer = createServer(app);

if (process.env.NODE_ENV !== 'production') {
  httpServer.on('upgrade', viteProxy.upgrade);
}

httpServer.listen(PORT, '0.0.0.0', () => {
  const key     = getGeminiKey();
  const keyHint = key ? `✓ set (${key.slice(0, 6)}...)` : '✗ MISSING — AI analysis will not work';
  console.log(`[Server] Running on http://0.0.0.0:${PORT}`);
  console.log(`[Server] GEMINI_API_KEY: ${keyHint}`);
  if (process.env.NODE_ENV !== 'production') {
    console.log('[Server] Dev mode — proxying UI to Vite on port 5173');
  }
});

// ─── Graceful shutdown ────────────────────────────────────────────────────────
// Prevents open connections from hanging on Replit deploy/restart.
function shutdown(signal) {
  console.log(`[Server] ${signal} received — shutting down gracefully`);
  httpServer.close(() => {
    console.log('[Server] HTTP server closed');
    process.exit(0);
  });
  // Force exit after 10 s if connections don't drain
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

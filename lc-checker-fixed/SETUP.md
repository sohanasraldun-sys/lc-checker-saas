# AI Integration Setup

## What changed (summary)

| File | Change |
|------|--------|
| `src/lib/analysisService.ts` | Enhanced local analysis + new `analyzeWithAI()` |
| `src/lib/supabaseClient.ts` | **New** — thin config reader (no Supabase SDK needed) |
| `src/components/AnalysisModal.tsx` | AI-first with local fallback, same UI structure |
| `supabase/functions/analyze/index.ts` | **New** — Deno edge function, holds API key server-side |
| `.env.example` | **New** — template for environment variables |

**Unchanged:** `App.tsx`, `extractText.ts`, `docGenerator.ts`, `pdfExport.ts`,
`GenerateFormModal.tsx`, `GenerateDocModal.tsx`, `UploadZone.tsx`, all UI components.

---

## Deployment (5 steps)

### Step 1 — Install Supabase CLI
```bash
npm install -g supabase
supabase login
```

### Step 2 — Link your project
```bash
supabase link --project-ref YOUR_PROJECT_REF
```

### Step 3 — Deploy the edge function
```bash
supabase functions deploy analyze
```

### Step 4 — Set the API key secret (server-side only, never in frontend)
```bash
supabase secrets set ANTHROPIC_API_KEY=sk-ant-api03-YOUR_KEY_HERE
```

### Step 5 — Add env vars to your frontend host
Copy `.env.example` → `.env` and fill in your Supabase URL and anon key.

For Replit: add them in Secrets.
For Vercel/Netlify: add in the project's Environment Variables panel.

```
VITE_SUPABASE_URL=https://abcdefgh.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...
```

---

## How it works at runtime

```
User clicks "Analyze Documents"
        │
        ▼
AnalysisModal.performAnalysis()
        │
        ├─ VITE_SUPABASE_URL set? ──YES──► analyzeWithAI()
        │                                       │
        │                                       ├─ POST /functions/v1/analyze
        │                                       │   (Bearer: anon key)
        │                                       │
        │                                       │  [Server-side Edge Function]
        │                                       │   reads ANTHROPIC_API_KEY
        │                                       │   calls claude-sonnet-4
        │                                       │   returns validated JSON
        │                                       │
        │                                       ├─ SUCCESS → show AI results + ✨ badge
        │                                       │
        │                                       └─ FAILURE → fall back to local
        │                                                     show amber warning banner
        │
        └─ not set ──────────────────────────► analyzeDocumentsLocally()
                                                show "Local" badge
```

---

## Fallback behaviour

If Supabase is not configured, or the edge function returns an error:
- `analyzeDocumentsLocally()` runs silently
- A soft amber warning banner appears: *"AI analysis unavailable — showing local analysis"*
- All existing buttons (Generate Form, Certificate, Report) still work identically
- No crash, no broken state

---

## Testing without Supabase

Leave `VITE_SUPABASE_URL` unset. The app runs entirely on local analysis.
The "Local" badge appears on the analysis modal instead of the "AI" badge.
Everything else is identical.

# 🚀 رفع المشروع على GitHub — خطوة بخطوة

## المتطلبات المسبقة
- Git مثبّت على جهازك
- حساب GitHub
- أنشئ **repository جديد** على GitHub (بدون README أو .gitignore)

---

## الخطوة 1 — الإعداد الأولي (مرة واحدة فقط)

```bash
# ادخل مجلد المشروع
cd lc-enhanced

# هيّئ git
git init

# اربط بـ GitHub (استبدل YOUR_USERNAME و YOUR_REPO_NAME)
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
```

---

## الخطوة 2 — إعداد ملف البيئة

```bash
# انسخ ملف البيئة التجريبي
cp .env.example .env

# ثم افتح .env وأضف قيمك الحقيقية:
#   VITE_SUPABASE_URL=https://xxxx.supabase.co
#   VITE_SUPABASE_ANON_KEY=eyJhbGci...
```

> ⚠️ **ملاحظة:** ملف `.env` مُدرج في `.gitignore` ولن يُرفع أبداً.

---

## الخطوة 3 — أول commit ورفع

```bash
# أضف كل الملفات
git add .

# تأكد أن .env غير مضمّن
git status

# أنشئ أول commit
git commit -m "feat: initial commit — LC Checker production-ready"

# ارفع على GitHub
git branch -M main
git push -u origin main
```

---

## الخطوة 4 — سير العمل اليومي

```bash
# بعد أي تعديل
git add .
git commit -m "وصف التعديل"
git push
```

---

## الخطوة 5 — نشر Supabase Edge Function

```bash
# سجّل دخولك إلى Supabase CLI
supabase login

# اربط المشروع (من لوحة Supabase: Settings > General > Reference ID)
supabase link --project-ref YOUR_PROJECT_REF

# ارفع مفتاح Anthropic كـ secret (لا يُخزَّن في الكود)
supabase secrets set ANTHROPIC_API_KEY=sk-ant-api03-...

# انشر الـ edge function
supabase functions deploy analyze
```

---

## ملاحظات أمنية مهمة

| ملف | في Git؟ | السبب |
|-----|---------|-------|
| `.env` | ❌ لا | يحتوي مفاتيح سرية |
| `.env.example` | ✅ نعم | قالب آمن بدون قيم حقيقية |
| `supabase/functions/` | ✅ نعم | كود الـ edge function |
| `ANTHROPIC_API_KEY` | ❌ لا | يُخزَّن فقط في Supabase Secrets |


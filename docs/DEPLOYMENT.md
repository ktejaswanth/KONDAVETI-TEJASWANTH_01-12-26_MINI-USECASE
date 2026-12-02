# TrayTrack Dual-Service Vercel Deployment Guide

## 1. Database & Edge Functions (Supabase)
1. Create a Supabase project (PostgreSQL + Auth + Storage).
2. Apply migrations sequentially in Supabase SQL Editor:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   - `supabase/migrations/0003_rpc_helpers.sql`
   - `supabase/migrations/0004_production_ops.sql`
3. Deploy Edge Functions (optional scheduled automation):
   ```bash
   supabase functions deploy ai-notifications
   supabase functions deploy report-scheduler
   ```
4. Verify RLS is enabled on all `public.*` tables and the `waste-images` bucket remains private.

---

## 2. Vercel Project A — TrayTrack Web Application (Next.js 16)
Create a Vercel project connected to this repository:
- **Root Directory:** `.` (repository root)
- **Framework Preset:** `Next.js`
- **Install Command:** `npm ci`
- **Build Command:** `npm run build`
- **Output Directory:** *(Vercel default `.next`)*

### Web Project Environment Variables
| Variable | Scope | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Supabase anon / publishable key (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` also supported) |
| `SUPABASE_URL` | Server | Same Supabase project URL |
| `SUPABASE_ANON_KEY` | Server | Same Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server Only** | Never expose with `NEXT_PUBLIC_` |
| `GEMINI_API_KEY` | **Server Only** | Google Gemini API key |
| `GEMINI_MODEL` | Server | `gemini-3.5-flash-lite` (default) or `gemini-3.8-flash` |
| `GEMINI_REASONING_MODEL` | Server | `gemini-3.8-flash` (or `gemini-4-carbon` if billing quota enabled) |
| `AI_SERVICE_URL` | Server | Production URL of Vercel Project B (Python FastAPI) |
| `AI_SERVICE_SECRET` | **Server Only** | Must match Python project's `AI_SERVICE_SECRET` |
| `NEXT_PUBLIC_APP_URL` | Client & Server | Deployed Web URL (e.g. `https://traytrack.vercel.app`) |
| `UPSTASH_REDIS_REST_URL` | Server (Optional) | Enables Redis distributed rate limiting; falls back to `public.check_rate_limit` in PostgreSQL |
| `UPSTASH_REDIS_REST_TOKEN` | **Server Only** (Optional) | Upstash Redis token |

---

## 3. Vercel Project B — TrayTrack Python AI/ML Service (FastAPI)
Create a **second independent Vercel project** from the same Git repository:
- **Root Directory:** `services/ai-ml`
- **Entrypoint:** `app.main:app` (configured in `services/ai-ml/pyproject.toml` and `services/ai-ml/index.py`)
- **Python Runtime:** `3.11` (`services/ai-ml/.python-version`)

### Python Project Environment Variables
| Variable | Notes |
|---|---|
| `AI_SERVICE_SECRET` | Shared HMAC-compared secret matching Web project |
| `SUPABASE_URL` | Enables durable `python_ml_jobs` PostgreSQL persistence across serverless cold starts |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used by Python service for durable job persistence |
| `YOLO_ENABLED` | `true` (with Large Functions) or `false` (with OpenCV + Gemini fallback) |
| `YOLO_MODEL_PATH` | `yolov8n.pt` |
| `MAX_IMAGE_BYTES` | `10485760` (10 MB) |
| `MIN_FORECAST_HISTORY_DAYS` | `14` |
| `VERCEL_SUPPORT_LARGE_FUNCTIONS` | Set to `1` if deploying full `requirements.txt` (`torch` + `ultralytics` > 500 MB) |

### Important Vercel Python Bundle Size & Serverless Notes
Measured local `site-packages` uncompressed footprint:
- Full `requirements.txt` (`torch` 1067.5 MB + `xgboost` 137.7 MB + `opencv-python-headless` 126.0 MB + `scipy` 110.2 MB + `numpy` 40.0 MB + `pandas` 37.4 MB + `scikit-learn` 29.4 MB + `pillow` 14.1 MB + FastAPI core ~3.2 MB) = **1565.5 MB+** even before `ultralytics`/`torchvision`.
- Standard Vercel Python Functions cap uncompressed bundles at **500 MB** (`requirements-vercel-light.txt` omits `torch`/`ultralytics`, leaving OpenCV + XGBoost + Scikit-learn + SciPy at ~498 MB — right near the 500 MB ceiling).
- **Recommended options:**
  1. Enable **Vercel Fluid Compute Large Functions (Beta)** via `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` (supports up to **5 GB** uncompressed) for full `requirements.txt`.
  2. Or deploy `services/ai-ml/Dockerfile` on Cloud Run / Render / Fly.io and set the Vercel Web project's `AI_SERVICE_URL` to that endpoint. (Vercel does not build `Dockerfile` as a standard Vercel serverless project.)
- **Durable Jobs:** When `VERCEL=1`, async submissions run inside the request lifecycle and persist full job records to Supabase `python_ml_jobs` (or SQLite locally) because Vercel serverless freezes background threads after HTTP responses.

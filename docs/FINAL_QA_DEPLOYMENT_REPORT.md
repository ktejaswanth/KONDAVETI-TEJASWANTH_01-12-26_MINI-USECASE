# TrayTrack — Final QA & Dual-Service Vercel Deployment Report

**Branch:** `fix/vercel-deployment-qa`  
**Base Commit:** `0bca5df`  
**Audit Date:** 2026-12-02

---

## 1. Executive Summary

TrayTrack has been audited, repaired, security-hardened, and prepared for dual-project Vercel deployment (`Next.js 16` Web App at `.` + `FastAPI` AI/ML service at `services/ai-ml`). All static analysis, TypeScript typechecking, Vitest unit/security isolation suites (`20/20`), Next.js production builds (`52/52` routes), and Python `pytest` suites (`9/9`) **PASS** after the final edits. Live Vercel cloud deployment remains **BLOCKED** pending `vercel login` / Vercel dashboard project linking and production secrets (`SUPABASE_SERVICE_ROLE_KEY`, production `AI_SERVICE_URL`).

---

## 2. Verification Matrix (Strict Statuses)

| Check / Area | Command / Evidence | Status | Notes |
|---|---|---|---|
| Branch & Repo Protection | `git checkout -b fix/vercel-deployment-qa` | **PASS** | Existing UI/API/migrations preserved; `0004_production_ops.sql` is additive-only |
| Onboarding & API Error Extraction | `src/app/api/v1/restaurants/route.ts`, `src/lib/api/response.ts` | **PASS** | Diagnostic extraction added for PostgREST/Auth errors; orphan restaurant cleanup added on member insert failure; fallback handles `PGRST202`/`42883` |
| Web Dependency Install | `npm ci` (Node `v22.12.0`) | **PASS** | Clean lockfile install (`576` packages, `0 vulnerabilities`) |
| ESLint (Next.js 16) | `npm run lint` (`eslint .`) | **PASS** | Replaced legacy `next lint`; `eslint.config.mjs` configured cleanly (`0` errors) |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | **PASS** | Added `typecheck` script to `package.json`; `0` errors |
| Vitest Suite (Unit + Security/Isolation) | `npm test` (`vitest run`) | **PASS** | `5` test files, `20/20` tests passed (calculations, validation/magic bytes, workflows/health, tenant & role isolation, frontend) |
| Next.js 16 Production Build | `npm run build` (`next build`) | **PASS** | `52/52` routes compiled & static/dynamic manifests generated (`src/proxy.ts` active) |
| Python ASGI Entrypoint & Pytest | `pytest -v` (`services/ai-ml`) | **PASS** | `9/9` passed including durable SQLite persistence across restart, retry, timeout, and idempotency tests |
| Active Health Checks | `GET /api/v1/health` & `GET /health` live probe | **PASS** | Real timed HTTP probes distinguish `unconfigured`, `reachable`, and `unavailable` with zero secrets |
| Gemini Models Live Probe | `@google/genai` `models.list()` + `generateContent` | **PASS** *(with env note)* | Confirmed `gemini-3.5-flash-lite` live `OK` (`1339ms`); `gemini-3.8-flash` intermittent `503`; `gemini-4-carbon` quota-gated (`429`); `gemini-2.5-flash` deprecated (`404`). Added automatic fallback in `client.ts`; local proxy TLS (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) accurately surfaced by health probe |
| Rate Limiting (Distributed + Fallback) | `src/lib/security/rate-limit.ts` + `0004_production_ops.sql` | **PASS** *(unit-tested; live Redis/PG RPC not tested)* | Upstash Redis REST + Supabase `public.check_rate_limit` RPC + local memory fallback, scoped `scope:rest:<restaurantId>:user:<userId>` |
| Live Multi-Instance Vercel Deployment | `vercel --version` (`50.23.2`), `vercel whoami` | **BLOCKED** | CLI reports `No existing credentials found`; requires `vercel login` / Vercel dashboard linking & production env vars |
| Live Supabase SQL Migration `0004` Execution | Direct IPv6 `db.*.supabase.co:5432` | **BLOCKED** | Local network is IPv4-only (`SUPABASE_SERVICE_ROLE_KEY` unset locally); apply `0004_production_ops.sql` in Supabase SQL Editor |
| Live Authenticated Cross-Tenant Integration Test | Requires two real Supabase accounts + session cookies | **NOT TESTED** | Verified via mocked `requireRestaurantContext` in Vitest (`401`/`403`) + RLS policy audit (`0002_rls_policies.sql`) |

---

## 3. Issues Identified & Repairs Applied

1. **Onboarding & API Diagnostic Masking (`src/lib/api/response.ts`, `src/app/api/v1/restaurants/route.ts`)**
   - `handleApiError()` previously fell back to generic `"Internal server error"` for non-`Error` objects lacking a string `.message`. Updated to extract `message`, `error_description`, `msg`, `error`, `details`, `hint`, and `code`.
   - Hardened `ctxOrRpcCreate()` to normalize array/object RPC responses, fall back on `PGRST202` or `42883`, upsert `profiles`, sanitize non-alphanumeric slugs, and delete orphaned `restaurants` rows if `restaurant_members` insert fails.

2. **Next.js 16 ESLint & Scripts (`package.json`, `eslint.config.mjs`, `src/proxy.ts`)**
   - Replaced deprecated `next lint` with `"lint": "eslint ."` and added `"typecheck": "tsc --noEmit"`.
   - Verified `src/proxy.ts` (replacing deprecated `src/middleware.ts`) protects all dashboard routes while permitting public auth routes.

3. **Google Gemini Model Verification & Resilience (`src/lib/env.ts`, `.env.example`, `src/lib/gemini/client.ts`)**
   - Live API inspection of `ai.models.list()` (`26` models) and `generateContent()` showed:
     - `gemini-2.5-flash` returned `404` (retired for new users).
     - `gemini-4-carbon` returned `429` (quota `0` on standard key).
     - `gemini-3.8-flash` hit intermittent `503` high-demand spikes.
     - `gemini-3.5-flash-lite` responded `200 OK` (`1339ms`).
   - Updated default `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_REASONING_MODEL=gemini-3.8-flash` in `src/lib/env.ts` and `.env.example` (still configurable via env vars) and added automatic fallback on `503`/`429`/`404` in `generateStructuredGeminiResponse()`.

4. **Active Health Checks (`src/lib/env.ts`, `src/app/api/v1/health/route.ts`, `src/app/settings/page.tsx`)**
   - Replaced URL-presence-only checks with timed `fetch` probes (`3500ms`) against Supabase (`/auth/v1/health`), Gemini (`/v1beta/models?pageSize=1` via `x-goog-api-key` header), and Python FastAPI (`/health`), returning `unconfigured | reachable | unavailable` without leaking secrets.
   - Added `localhost` -> `127.0.0.1` IPv4 fallback in `src/lib/env.ts` and `src/lib/ml/client.ts` for Windows Node IPv6 `::1` connection-refusal cases.

5. **Production Shared Rate Limiting (`src/lib/security/rate-limit.ts`, `supabase/migrations/0004_production_ops.sql`)**
   - Implemented `checkRateLimitDistributed()` with Upstash Redis REST pipeline (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`), secondary Supabase PostgreSQL `public.check_rate_limit` atomic RPC fallback, and local-dev in-memory sliding-window fallback, scoped per `restaurantId` and `userId`.
   - Updated `enforceGeminiRateLimit()` across `client.ts`, `geminiChatService.ts`, `geminiImageService.ts`, and `/api/v1/ai/vision/analyze`.

6. **Durable Python Job Persistence (`services/ai-ml/app/jobs.py`, `services/ai-ml/app/config.py`, `services/ai-ml/app/main.py`)**
   - Replaced the volatile in-memory `_jobs` dictionary with `DurableJobStore`:
     - Uses Supabase PostgreSQL (`python_ml_jobs` via REST + `SUPABASE_SERVICE_ROLE_KEY`) when configured for serverless multi-instance persistence.
     - Falls back to durable SQLite (`WAL` mode at `JOB_STORE_PATH`) locally so jobs survive instance/process restarts.
   - Added `idempotency_key` deduplication, bounded retry backoff, execution timeouts, and `VERCEL=1` inline-completion mode (persisting full state before serverless freezing).

7. **Image Analysis Reliability & Security Hardening (`src/lib/security/validation.ts`, `src/app/api/v1/ai/vision/analyze/route.ts`, `src/app/api/v1/menu/route.ts`, `src/app/api/v1/ingredients/route.ts`)**
   - Added `validateImageBufferSignature()` checking JPEG/PNG/WebP magic bytes alongside MIME type and `10 MB` cap.
   - Added Storage & DB cleanup on partial failures and enforced `estimated_weight_grams = null` when uncalibrated + `requires_human_verification = true`.
   - **Security fix discovered via new tests:** `PATCH /api/v1/menu` and `PATCH /api/v1/ingredients` lacked role restrictions present on `DELETE`. Both now enforce `["owner", "manager", "chef"]` and `["owner", "manager", "inventory_manager"]` respectively.
   - Verified no client file (`"use client"`) imports `createAdminSupabaseClient`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or `AI_SERVICE_SECRET`.

---

## 4. Vercel Dual-Service Architecture & Python Bundle Audit

### Project A — Web Application (Root Directory `.`)
- `vercel.json`: Next.js framework (`npm ci`, `npm run build`), `maxDuration: 30` for AI/forecasting/reports API functions.

### Project B — Python AI/ML Service (Root Directory `services/ai-ml`)
- `services/ai-ml/pyproject.toml`: `[tool.vercel] entrypoint = "app.main:app"`, Python `>=3.11,<3.13`, plus `[tool.pytest.ini_options] pythonpath = ["."]`.
- `services/ai-ml/index.py`: re-exports `app` for Vercel entrypoint detection.
- `services/ai-ml/vercel.json`: sets `maxDuration: 60` and excludes `tests/**`, `Dockerfile`, `*.pt`, `__pycache__/**`, and `.pytest_cache/**`.

### Measured Python Dependency Bundle Size vs Vercel Limits
Uncompressed footprint measured from local Python `site-packages`:
- `torch` (`2.2.0`): `1067.5 MB` *(plus `ultralytics` + `torchvision` when installed)*
- `xgboost` (`3.2.0`): `137.7 MB`
- `opencv-python-headless` (`5.1.0.95`): `126.0 MB`
- `scipy` (`1.16.3`): `110.2 MB`
- `numpy` (`2.4.6`): `40.0 MB`
- `pandas` (`2.2.2`): `37.4 MB`
- `scikit-learn` (`1.4.2`): `29.4 MB`
- `pillow` (`12.3.0`): `14.1 MB`
- `fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `httpx`, `python-multipart`: `~3.2 MB`
- **Total already installed (before `ultralytics`/`torchvision`):** `1565.5 MB`

**Important Deployment Constraint:**
- Standard Vercel Python Functions enforce a **500 MB** uncompressed limit (`requirements-vercel-light.txt` omits `torch`/`ultralytics`, totaling `~498 MB` uncompressed — right at the 500 MB threshold).
- Full `requirements.txt` (`torch` + `ultralytics`) **exceeds** the 500 MB limit and requires either:
  1. Enabling **Vercel Fluid Compute Large Functions (Beta)** (`VERCEL_SUPPORT_LARGE_FUNCTIONS=1`, up to `5 GB` uncompressed), **or**
  2. Hosting `services/ai-ml/Dockerfile` on Cloud Run / Render / Fly.io and pointing Project A's `AI_SERVICE_URL` to that HTTPS URL. *(Vercel does not deploy `Dockerfile` as a standard Vercel serverless build.)*

---

## 5. CI Pipeline & Deployment Environment Checklist

- Added `.github/workflows/ci.yml` executing `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (Node 22), and `pip install -r requirements-vercel-light.txt pytest pytest-asyncio` + `pytest -v` (Python 3.11) on pushes and PRs.
- Complete environment-variable checklist for both Vercel projects is documented in [`docs/DEPLOYMENT.md`](./DEPLOYMENT.md).

---

## 6. Next Actions Before Production Cutover

1. Execute [`supabase/migrations/0004_production_ops.sql`](../supabase/migrations/0004_production_ops.sql) in the Supabase SQL Editor.
2. Link two Vercel projects from `ktejaswanth/KONDAVETI-TEJASWANTH_01-12-26_MINI-USECASE` (Root `.` and Root `services/ai-ml`), configure production secrets (including `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `AI_SERVICE_SECRET`, and `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` if using full `requirements.txt` on Vercel), and set `AI_SERVICE_URL` on the web project to Project B's URL.
3. Verify `/api/v1/health` reports `"status": "healthy"` with `supabase.reachable`, `gemini.reachable`, and `mlService.reachable` all `true` in production.

# TrayTrack — AI-Powered Restaurant Intelligence & Food Waste Management Platform

**Smarter Meals. Less Waste.**

TrayTrack is a multi-tenant SaaS platform that helps restaurant owners, managers, chefs, kitchen staff, and inventory managers measure food waste, identify root causes, forecast meal demand, optimize daily food preparation, and prevent inventory shortages using PostgreSQL, Google Gemini, YOLO + OpenCV, XGBoost, Scikit-learn, and SciPy.

---

## Architecture Overview

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, Recharts, TanStack Table, Framer Motion, React Hook Form, Zod | Multi-tenant SaaS dashboard, 14 operational & AI modules, PDF/CSV exports |
| **Database & Auth** | Supabase PostgreSQL, Supabase Auth, Supabase Storage, Supabase Realtime | 27 tenant-isolated tables, RLS policies, private `waste-images` bucket, live updates |
| **Edge Functions** | Supabase Edge Functions (`Deno`) | Automated inventory alert evaluation & report period aggregation |
| **AI Reasoning** | Google Gemini API (`@google/genai`) | Controlled function-calling chat assistant, structured insights, report narratives, menu analysis, complementary visual inspection |
| **ML & Vision Service** | Python FastAPI (`services/ai-ml`) | YOLO + OpenCV plate segmentation, XGBoost demand forecasting, Isolation Forest anomaly detection, SciPy preparation optimization |

---

## Project Structure

```text
.
├── .env.example
├── package.json
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql      # All 27 PostgreSQL tables, indexes & triggers
│   │   ├── 0002_rls_policies.sql        # Strict restaurant-level RLS, storage & realtime
│   │   └── 0003_rpc_helpers.sql         # Transactional restaurant creation & stock adjustment RPCs
│   └── functions/
│       ├── ai-notifications/index.ts
│       └── report-scheduler/index.ts
├── services/ai-ml/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                      # FastAPI endpoints & background job polling
│   │   ├── jobs.py                      # Async worker pool (queued/processing/completed/failed)
│   │   └── services/
│   │       ├── vision.py                # YOLO + OpenCV segmentation & annotated overlays
│   │       ├── forecasting.py           # XGBoost 7/14/30-day demand forecasting
│   │       ├── anomaly.py               # Scikit-learn Isolation Forest anomaly detection
│   │       └── optimization.py          # SciPy linear programming prep planner
│   └── tests/test_ml_services.py
├── src/
│   ├── app/                             # Next.js App Router pages & /api/v1/* routes
│   ├── components/                      # AppShell, RestaurantContext, UI primitives
│   └── lib/
│       ├── gemini/                      # 6 modular Gemini services + tool router + Zod validation
│       ├── ml/                          # FastAPI ML client
│       ├── calculations/                # Deterministic waste cost, recipe cost, replenishment, CO2e
│       └── supabase/                    # SSR & browser Supabase clients + auth/role guard
└── docs/
    ├── API.md
    ├── TESTING.md
    └── DEPLOYMENT.md
```

---

## Quick Start (Local Development)

### 1. Environment Variables
Copy `.env.example` to `.env.local` and supply your credentials:
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only)
- `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.8-flash`), `GEMINI_REASONING_MODEL` (default `gemini-4-carbon`)
- `AI_SERVICE_URL` (e.g. `http://localhost:8000`) and `AI_SERVICE_SECRET`

### 2. Apply Supabase Migrations
Run the SQL files inside `supabase/migrations/` in order (`0001`, `0002`, `0003`) via the Supabase CLI (`supabase db push`) or Supabase SQL Editor.

### 3. Start Python AI/ML Service
```bash
cd services/ai-ml
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Start Next.js Frontend & APIs
```bash
npm install
npm run dev
```
Visit `http://localhost:3000`, register an account, create your restaurant workspace, and optionally click **Load Starter Data** in the header to seed 28 days of sample kitchen records into PostgreSQL.

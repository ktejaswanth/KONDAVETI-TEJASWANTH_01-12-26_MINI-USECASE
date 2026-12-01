# TrayTrack Deployment Guide

## 1. Database & Edge Functions (Supabase)
1. Create a Supabase project.
2. Apply migrations in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   - `supabase/migrations/0003_rpc_helpers.sql`
3. Deploy Edge Functions:
   ```bash
   supabase functions deploy ai-notifications
   supabase functions deploy report-scheduler
   ```
4. Verify RLS is enabled on all 27 `public.*` tables and the `waste-images` bucket is private.

## 2. Python FastAPI AI/ML Service
Deploy `services/ai-ml/Dockerfile` to Cloud Run, Fly.io, Railway, or Render:
- Set `AI_SERVICE_SECRET` to a strong random secret shared with Next.js.
- Mount or bake YOLOv8 weights (`yolov8n.pt`) if full object detection is desired alongside OpenCV segmentation.

## 3. Frontend & APIs (Vercel)
1. Connect repository to Vercel.
2. Configure environment variables matching `.env.example` (keep `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `AI_SERVICE_SECRET` server-only).
3. Set `AI_SERVICE_URL` to your deployed FastAPI URL.
4. Deploy with `next build`.

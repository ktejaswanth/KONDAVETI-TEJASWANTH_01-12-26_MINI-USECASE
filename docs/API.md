# TrayTrack Versioned API Documentation (`/api/v1`)

All protected endpoints authenticate the user via Supabase Auth cookies and verify active membership in `restaurant_members` before executing any query or AI operation.

## Authentication, Profile & Restaurants
- `GET /api/v1/health` — Returns public integration readiness flags (Supabase, Gemini, Python ML) without exposing secrets.
- `GET /api/v1/profile` — Returns the authenticated user's profile and active restaurant memberships.
- `PATCH /api/v1/profile` — Updates `full_name`, `phone`, or `default_restaurant_id`.
- `GET /api/v1/restaurants` — Lists restaurants where the authenticated user is an active member.
- `POST /api/v1/restaurants` — Creates a restaurant via `create_restaurant_with_owner` RPC and assigns `owner` role.
- `PATCH /api/v1/restaurants` — Updates restaurant configuration (Owner/Manager only).
- `POST /api/v1/restaurants/seed-sample` — Optional onboarding helper inserting 28 days of starter PostgreSQL records into an empty restaurant.
- `GET /api/v1/team` / `PATCH /api/v1/team` — Lists and updates restaurant team member roles.

## Waste, Menu, Ingredients & Inventory
- `GET /api/v1/waste?restaurantId=...&days=30` — Lists non-deleted waste records.
- `POST /api/v1/waste` — Records a waste event; computes cost from ingredient unit cost when omitted.
- `DELETE /api/v1/waste?id=...` — Soft-deletes a waste record (`owner`, `manager`, `chef`).
- `GET /api/v1/waste/analytics` — Aggregates KPIs, daily trends, category distribution, top wasted dishes, and actual vs forecast demand.
- `GET /api/v1/menu` / `POST /api/v1/menu` — Manages menu categories, menu items with recipe links, and daily `meal_records`.
- `GET /api/v1/ingredients` / `POST /api/v1/ingredients` — Manages ingredient catalog and initial inventory.
- `GET /api/v1/inventory` — Returns live stock, forecast-driven expected usage, days remaining, expiry risk, and replenishment recommendations.
- `POST /api/v1/inventory/adjust` — Executes `adjust_inventory_stock` atomic RPC with transaction & audit logs.

## AI, Vision, Forecasting & Decision Center
- `GET /api/v1/ai/vision/analyze` — Lists uploaded waste scans with short-lived signed Storage URLs.
- `POST /api/v1/ai/vision/analyze` — Validates image (`jpeg/png/webp`, max 10 MB), stores in private bucket, calls Python YOLO/OpenCV + Gemini multimodal.
- `GET /api/v1/ai/vision/jobs/:id` — Polls job progress (`queued | processing | completed | failed`).
- `POST /api/v1/ai/vision/jobs/:id` — Staff human-in-the-loop verification saving a confirmed `waste_records` row.
- `GET /api/v1/forecasting` / `POST /api/v1/forecasting/generate` — Trains XGBoost for 7/14/30-day horizons and generates Gemini narrative summary.
- `GET /api/v1/preparation-planner` / `POST /api/v1/preparation-planner` — Runs SciPy prep optimization, toggles checklist items, and records manager approval.
- `POST /api/v1/ai/chat` — Streams grounded Gemini Assistant responses (`text/event-stream`) using 8 approved restaurant-scoped analytics tools.
- `GET /api/v1/ai/conversations` / `DELETE /api/v1/ai/conversations` — Lists or deletes user conversations.
- `POST /api/v1/ai/insights/generate` — Runs Isolation Forest anomaly scan + Gemini operational/menu/cost insights.
- `GET /api/v1/ai/recommendations` — Lists recommendations and anomaly events.
- `GET /api/v1/ai/decisions` / `PATCH /api/v1/ai/decisions` — Lists recommendations + audit decision logs; marks review/completed.
- `POST /api/v1/ai/decisions/:id/approve` & `POST /api/v1/ai/decisions/:id/reject` — Owner/Manager approval actions with audit trail.
- `GET /api/v1/reports` / `POST /api/v1/reports/generate` — Generates 8 report types with DB metrics and Gemini summaries.
- `GET /api/v1/sustainability` — Returns measured waste vs target and estimated CO2e/water impact.
- `GET /api/v1/notifications` / `PATCH /api/v1/notifications` — Fetches and marks notifications as read.

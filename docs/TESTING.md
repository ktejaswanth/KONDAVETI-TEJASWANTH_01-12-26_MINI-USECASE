# TrayTrack Testing & Evaluation Guide

## 1. Frontend & Backend Unit/Integration Tests (Vitest)
```bash
npm test
```
Covers:
- `src/__tests__/calculations.test.ts`: Waste cost, recipe cost per serving with prep loss, replenishment formula, and sustainability estimates.
- `src/__tests__/security-and-validation.test.ts`: Sliding-window rate limiting, image MIME/size validation, Gemini structured JSON Zod validation and malformed payload rejection.
- `src/__tests__/api-isolation.test.ts`: Unauthenticated (401) and cross-tenant (403) rejection on `/api/v1/waste` and `/api/v1/ai/decisions/:id/approve`.
- `src/__tests__/frontend.test.tsx`: Landing page, Login form, TanStack DataTable filtering, and Empty/Error states.

## 2. Python ML & Computer Vision Tests (Pytest)
```bash
cd services/ai-ml
pytest -v
```
Covers `services/ai-ml/tests/test_ml_services.py`:
- OpenCV plate segmentation schema validation & `estimated_weight_grams = None` without calibrated reference.
- XGBoost `insufficient_data = True` when fewer than 14 days exist.
- XGBoost validation metrics (`mae`, `rmse`) and prediction intervals on 28-day history.
- Scikit-learn Isolation Forest waste spike detection without personal blame wording.
- SciPy `linprog` preparation optimization respecting ingredient inventory caps.

## 3. Production TypeScript & Next.js Build Check
```bash
npx tsc --noEmit
npm run build
```

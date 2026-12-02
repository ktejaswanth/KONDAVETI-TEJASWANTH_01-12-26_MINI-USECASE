from __future__ import annotations

from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from .config import settings
from .jobs import job_manager
from .security import verify_service_secret

app = FastAPI(
    title="TrayTrack AI/ML Service",
    version="1.0.0",
    description="Modular YOLO+OpenCV vision, XGBoost forecasting, Scikit-learn anomaly detection, and SciPy preparation optimization.",
)


class ForecastRequest(BaseModel):
    horizon_days: int = Field(default=7, ge=7, le=30)
    meal_records: list[dict[str, Any]] = Field(default_factory=list)
    menu_items: list[dict[str, Any]] = Field(default_factory=list)
    run_async: bool = False
    idempotency_key: str | None = None
    restaurant_id: str | None = None


class AnomalyRequest(BaseModel):
    waste_records: list[dict[str, Any]] = Field(default_factory=list)
    meal_records: list[dict[str, Any]] = Field(default_factory=list)
    stock_adjustments: list[dict[str, Any]] = Field(default_factory=list)


class OptimizationRequest(BaseModel):
    forecast_items: list[dict[str, Any]] = Field(default_factory=list)
    recipes: list[dict[str, Any]] = Field(default_factory=list)
    inventory: list[dict[str, Any]] = Field(default_factory=list)
    waste_rates_by_item: dict[str, float] = Field(default_factory=dict)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "traytrack-ai-ml",
        "secret_enforced": bool(settings.ai_service_secret.strip()),
        "yolo_enabled": settings.yolo_enabled,
        "durable_jobs": True,
        "job_backend": job_manager.backend_name,
    }


@app.post("/api/v1/vision/analyze", dependencies=[Depends(verify_service_secret)])
async def analyze_vision(
    image_id: str = Form(...),
    file: UploadFile = File(...),
    calibrated_plate_area_grams: float | None = Form(default=None),
    run_async: bool = Form(default=False),
    idempotency_key: str | None = Form(default=None),
    restaurant_id: str | None = Form(default=None),
) -> dict[str, Any]:
    if file.content_type not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(status_code=400, detail="Unsupported image MIME type.")

    image_bytes = await file.read()
    if len(image_bytes) == 0 or len(image_bytes) > settings.max_image_bytes:
        raise HTTPException(status_code=400, detail="Image size out of bounds (max 10 MB).")

    if run_async:
        def _run_vision() -> dict[str, Any]:
            from .services.vision import analyze_plate_image

            return analyze_plate_image(image_id, image_bytes, calibrated_plate_area_grams)

        job_id = job_manager.submit(
            "vision_detection",
            _run_vision,
            restaurant_id=restaurant_id,
            idempotency_key=idempotency_key,
        )
        job = job_manager.get(job_id)
        return {"job_id": job_id, "status": job["status"] if job else "queued"}

    try:
        from .services.vision import analyze_plate_image

        return analyze_plate_image(image_id, image_bytes, calibrated_plate_area_grams)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/forecasting/train-predict", dependencies=[Depends(verify_service_secret)])
def run_forecasting(payload: ForecastRequest) -> dict[str, Any]:
    from .services.forecasting import forecast_meal_demand

    if payload.run_async:
        job_id = job_manager.submit(
            "demand_forecast",
            lambda: forecast_meal_demand(
                payload.meal_records, payload.menu_items, payload.horizon_days
            ),
            restaurant_id=payload.restaurant_id,
            idempotency_key=payload.idempotency_key,
        )
        job = job_manager.get(job_id)
        return {"job_id": job_id, "status": job["status"] if job else "queued"}

    return forecast_meal_demand(
        payload.meal_records, payload.menu_items, payload.horizon_days
    )


@app.post("/api/v1/anomalies/detect", dependencies=[Depends(verify_service_secret)])
def run_anomaly_detection(payload: AnomalyRequest) -> dict[str, Any]:
    from .services.anomaly import detect_waste_and_usage_anomalies

    events = detect_waste_and_usage_anomalies(
        payload.waste_records, payload.meal_records, payload.stock_adjustments
    )
    return {"count": len(events), "anomalies": events}


@app.post("/api/v1/preparation/optimize", dependencies=[Depends(verify_service_secret)])
def run_prep_optimization(payload: OptimizationRequest) -> dict[str, Any]:
    from .services.optimization import optimize_preparation_plan

    return optimize_preparation_plan(
        payload.forecast_items,
        payload.recipes,
        payload.inventory,
        payload.waste_rates_by_item,
    )


@app.get("/api/v1/jobs/{job_id}", dependencies=[Depends(verify_service_secret)])
def get_job_status(job_id: str) -> dict[str, Any]:
    job = job_manager.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job

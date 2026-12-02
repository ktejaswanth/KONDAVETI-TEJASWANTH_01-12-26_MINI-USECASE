from __future__ import annotations

from datetime import date, timedelta
import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app
from app.services.anomaly import detect_waste_and_usage_anomalies
from app.services.forecasting import forecast_meal_demand
from app.services.optimization import optimize_preparation_plan
from app.services.vision import analyze_plate_image

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_vision_opencv_segmentation_returns_schema_and_null_weight_without_calibration():
    # Create synthetic plate image (white background with colored food blob in center)
    img = np.full((300, 300, 3), 245, dtype=np.uint8)
    cv2.circle(img, (150, 150), 55, (40, 120, 210), -1)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok

    result = analyze_plate_image("img-1", buf.tobytes(), calibrated_plate_area_grams=None)
    assert result["image_id"] == "img-1"
    assert result["requires_human_verification"] is True
    assert result["estimated_weight_grams"] is None
    assert 0 <= result["estimated_leftover_percentage"] <= 100
    assert 0 <= result["confidence_score"] <= 1
    assert isinstance(result["annotated_image_base64"], str) and len(result["annotated_image_base64"]) > 50


def test_forecast_flags_insufficient_data_when_less_than_14_days():
    menu = [{"id": "m1", "name": "Chicken Biryani"}]
    records = [
        {"menu_item_id": "m1", "service_date": (date.today() - timedelta(days=i)).isoformat(), "quantity_sold": 30 + i}
        for i in range(5)
    ]
    res = forecast_meal_demand(records, menu, horizon_days=7)
    assert res["insufficient_data"] is True
    assert len(res["predictions"]) == 7


def test_forecast_accuracy_and_bounds_on_28_days_history():
    menu = [{"id": "m1", "name": "Chicken Biryani"}, {"id": "m2", "name": "Veg Biryani"}]
    records = []
    start = date.today() - timedelta(days=28)
    for d in range(28):
        dt = (start + timedelta(days=d)).isoformat()
        weekend_boost = 15 if (start + timedelta(days=d)).weekday() >= 5 else 0
        records.append({"menu_item_id": "m1", "service_date": dt, "quantity_sold": 50 + weekend_boost})
        records.append({"menu_item_id": "m2", "service_date": dt, "quantity_sold": 35 + weekend_boost})

    res = forecast_meal_demand(records, menu, horizon_days=7)
    assert res["insufficient_data"] is False
    assert len(res["predictions"]) == 14
    assert "mae" in res["model_metrics"]
    for p in res["predictions"]:
        assert p["lower_bound_servings"] <= p["predicted_servings"] <= p["upper_bound_servings"]


def test_anomaly_detection_identifies_waste_spike_without_blame():
    waste_records = [
        {"recorded_at": f"2026-11-{day:02d}T18:00:00Z", "quantity_wasted_kg": 4.2, "estimated_cost": 25.0}
        for day in range(1, 12)
    ]
    waste_records.append(
        {"recorded_at": "2026-11-12T18:00:00Z", "quantity_wasted_kg": 24.5, "estimated_cost": 145.0}
    )
    events = detect_waste_and_usage_anomalies(waste_records, [], [])
    assert len(events) >= 1
    assert events[0]["anomaly_category"] == "waste_spike"
    assert "misconduct" not in events[0]["explanation"].lower()


def test_preparation_optimization_respects_inventory_caps():
    forecast_items = [
        {"menu_item_id": "m1", "menu_item_name": "Biryani", "predicted_servings": 100}
    ]
    recipes = [
        {"menu_item_id": "m1", "ingredient_id": "i1", "ingredient_name": "Basmati Rice", "unit": "kg", "quantity_per_serving": 0.2, "prep_loss_factor": 0.0}
    ]
    # Only 10 kg rice available -> max 50 servings!
    inventory = [{"ingredient_id": "i1", "ingredient_name": "Basmati Rice", "unit": "kg", "quantity_on_hand": 10.0}]
    res = optimize_preparation_plan(forecast_items, recipes, inventory, {"m1": 0.05})
    assert res["items"][0]["recommended_prep_servings"] <= 50


def test_fastapi_vision_and_forecast_and_anomaly_endpoints():
    img = np.full((240, 240, 3), 240, dtype=np.uint8)
    cv2.circle(img, (120, 120), 45, (30, 100, 200), -1)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok

    v_resp = client.post(
        "/api/v1/vision/analyze",
        data={"image_id": "test-img-api"},
        files={"file": ("plate.jpg", buf.tobytes(), "image/jpeg")},
    )
    assert v_resp.status_code == 200
    assert v_resp.json()["requires_human_verification"] is True

    f_resp = client.post(
        "/api/v1/forecasting/train-predict",
        json={
            "horizon_days": 7,
            "menu_items": [{"id": "m1", "name": "Biryani"}],
            "meal_records": [
                {"menu_item_id": "m1", "service_date": (date.today() - timedelta(days=i)).isoformat(), "quantity_sold": 40 + (i % 5)}
                for i in range(1, 20)
            ],
        },
    )
    assert f_resp.status_code == 200
    assert len(f_resp.json()["predictions"]) == 7

    a_resp = client.post(
        "/api/v1/anomalies/detect",
        json={
            "waste_records": [
                {"recorded_at": f"2026-11-{d:02d}T18:00:00Z", "quantity_wasted_kg": 3.0, "estimated_cost": 18.0}
                for d in range(1, 10)
            ] + [{"recorded_at": "2026-11-10T18:00:00Z", "quantity_wasted_kg": 22.0, "estimated_cost": 140.0}],
            "meal_records": [],
            "stock_adjustments": [],
        },
    )
    assert a_resp.status_code == 200
    assert a_resp.json()["count"] >= 1


def test_fastapi_rejects_invalid_service_secret_when_configured(monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "ai_service_secret", "super-secret-token")

    bad_resp = client.post("/api/v1/anomalies/detect", json={})
    assert bad_resp.status_code == 401

    good_resp = client.post(
        "/api/v1/anomalies/detect",
        headers={"X-AI-Service-Secret": "super-secret-token"},
        json={},
    )
    assert good_resp.status_code == 200


def test_durable_job_manager_persists_across_restart_retries_timeouts_and_idempotency(tmp_path):
    from app.jobs import DurableJobStore, JobManager

    db_file = str(tmp_path / "jobs.db")
    manager1 = JobManager(store=DurableJobStore(db_path=db_file), retry_backoff_seconds=0.01)

    attempts = {"count": 0}

    def flaky_once() -> dict[str, str]:
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise RuntimeError("transient glitch")
        return {"ok": "recovered"}

    job_id = manager1.submit(
        "demand_forecast",
        flaky_once,
        idempotency_key="forecast-idem-1",
        max_attempts=3,
        sync_execute=True,
    )
    # Duplicate submission with same idempotency_key must return existing job_id without re-running
    dup_id = manager1.submit(
        "demand_forecast",
        lambda: {"ok": "should-not-run"},
        idempotency_key="forecast-idem-1",
        sync_execute=True,
    )
    assert dup_id == job_id
    assert attempts["count"] == 2

    # Simulate instance restart by creating a brand new Store & JobManager pointing at same DB
    manager2 = JobManager(store=DurableJobStore(db_path=db_file), retry_backoff_seconds=0.01)
    recovered = manager2.get(job_id)
    assert recovered is not None
    assert recovered["status"] == "completed"
    assert recovered["attempts"] == 2
    assert recovered["result"] == {"ok": "recovered"}

    # Timeout handling test
    import time

    def slow_job() -> dict[str, str]:
        time.sleep(0.3)
        return {"ok": "late"}

    timeout_id = manager2.submit(
        "vision_detection",
        slow_job,
        timeout_seconds=0.06,
        max_attempts=1,
        sync_execute=True,
    )
    timed_out = manager2.get(timeout_id)
    assert timed_out is not None
    assert timed_out["status"] == "failed"
    assert "timed out" in (timed_out["error"] or "").lower()

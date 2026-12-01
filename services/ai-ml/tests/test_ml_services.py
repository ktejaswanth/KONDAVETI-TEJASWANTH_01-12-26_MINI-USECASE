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

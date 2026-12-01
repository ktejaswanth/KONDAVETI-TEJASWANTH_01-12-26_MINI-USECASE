from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest


def detect_waste_and_usage_anomalies(
    waste_records: list[dict[str, Any]],
    meal_records: list[dict[str, Any]],
    stock_adjustments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Runs Scikit-learn Isolation Forest and baseline statistical checks to detect
    unusual waste spikes, prep-vs-served gaps, and abnormal stock adjustments.
    Never assigns personal blame or misconduct labels.
    """
    anomalies: list[dict[str, Any]] = []

    # 1. Daily waste spike detection via Isolation Forest
    if len(waste_records) >= 5:
        wdf = pd.DataFrame(waste_records)
        wdf["date"] = pd.to_datetime(wdf["recorded_at"]).dt.date
        wdf["quantity_wasted_kg"] = pd.to_numeric(wdf["quantity_wasted_kg"], errors="coerce").fillna(0.0)
        wdf["estimated_cost"] = pd.to_numeric(wdf.get("estimated_cost", 0.0), errors="coerce").fillna(0.0)

        daily_waste = (
            wdf.groupby("date", as_index=False)
            .agg(total_kg=("quantity_wasted_kg", "sum"), total_cost=("estimated_cost", "sum"))
            .sort_values("date")
        )

        if len(daily_waste) >= 7:
            features = daily_waste[["total_kg", "total_cost"]].to_numpy(dtype=float)
            iso = IsolationForest(contamination=0.12, random_state=42)
            preds = iso.fit_predict(features)
            baseline_kg = float(daily_waste["total_kg"].median())
            for idx, label in enumerate(preds):
                row = daily_waste.iloc[idx]
                actual_kg = float(row["total_kg"])
                if label == -1 and actual_kg > baseline_kg * 1.35:
                    dev_pct = ((actual_kg - baseline_kg) / max(0.01, baseline_kg)) * 100.0
                    severity = "critical" if dev_pct >= 100 else "high" if dev_pct >= 60 else "medium"
                    anomalies.append(
                        {
                            "anomaly_category": "waste_spike",
                            "detected_at": f"{row['date']}T18:00:00Z",
                            "affected_entity_name": "Daily Total Kitchen Waste",
                            "actual_measurement": round(actual_kg, 2),
                            "expected_baseline": round(baseline_kg, 2),
                            "deviation_pct": round(dev_pct, 1),
                            "unit": "kg",
                            "severity": severity,
                            "explanation": (
                                f"Recorded waste of {actual_kg:.2f} kg on {row['date']} exceeded "
                                f"the historical median baseline of {baseline_kg:.2f} kg by {dev_pct:.1f}%."
                            ),
                            "suggested_investigation": (
                                "Review batch sizes, meal-period demand alignment, and storage logs for that service date."
                            ),
                        }
                    )

    # 2. Prep-vs-served gap anomalies on meal_records
    if meal_records:
        mdf = pd.DataFrame(meal_records)
        mdf["prepared"] = pd.to_numeric(mdf["quantity_prepared"], errors="coerce").fillna(0.0)
        mdf["sold"] = pd.to_numeric(mdf["quantity_sold"], errors="coerce").fillna(0.0)
        mdf["gap"] = np.maximum(0.0, mdf["prepared"] - mdf["sold"])
        mdf["gap_pct"] = np.where(mdf["prepared"] > 0, (mdf["gap"] / mdf["prepared"]) * 100.0, 0.0)

        for _, row in mdf[mdf["gap_pct"] >= 35.0].head(10).iterrows():
            if float(row["prepared"]) < 5:
                continue
            item_name = row.get("menu_item_name") or "Menu Item"
            anomalies.append(
                {
                    "anomaly_category": "prep_vs_served_gap",
                    "detected_at": f"{row['service_date']}T22:00:00Z",
                    "menu_item_id": row.get("menu_item_id"),
                    "affected_entity_name": item_name,
                    "actual_measurement": round(float(row["gap"]), 1),
                    "expected_baseline": round(float(row["prepared"]) * 0.1, 1),
                    "deviation_pct": round(float(row["gap_pct"]), 1),
                    "unit": "servings",
                    "severity": "high" if row["gap_pct"] >= 50 else "medium",
                    "explanation": (
                        f"{item_name} had {int(row['prepared'])} servings prepared vs "
                        f"{int(row['sold'])} served ({row['gap_pct']:.1f}% unserved gap) on {row['service_date']}."
                    ),
                    "suggested_investigation": (
                        "Compare prep plan target with actual footfall and adjust batch staging for this day of week."
                    ),
                }
            )

    # 3. Abnormal stock adjustments (e.g., sudden large negative recount or spoilage)
    if len(stock_adjustments) >= 5:
        sdf = pd.DataFrame(stock_adjustments)
        sdf["delta"] = pd.to_numeric(sdf["new_quantity"], errors="coerce") - pd.to_numeric(
            sdf["previous_quantity"], errors="coerce"
        )
        sdf["abs_delta"] = sdf["delta"].abs()
        med_delta = float(sdf["abs_delta"].median())
        for _, row in sdf[sdf["abs_delta"] > max(5.0, med_delta * 2.5)].head(8).iterrows():
            ing_name = row.get("ingredient_name") or "Ingredient"
            actual = round(float(row["abs_delta"]), 2)
            anomalies.append(
                {
                    "anomaly_category": "abnormal_stock_adjustment",
                    "detected_at": str(row.get("created_at") or ""),
                    "ingredient_id": row.get("ingredient_id"),
                    "affected_entity_name": ing_name,
                    "actual_measurement": actual,
                    "expected_baseline": round(med_delta, 2),
                    "deviation_pct": round(((actual - med_delta) / max(0.1, med_delta)) * 100.0, 1),
                    "unit": str(row.get("unit") or "units"),
                    "severity": "medium",
                    "explanation": (
                        f"Stock adjustment of {row['delta']:+.2f} on {ing_name} (reason: {row.get('reason')}) "
                        f"is significantly larger than the typical adjustment magnitude ({med_delta:.2f})."
                    ),
                    "suggested_investigation": (
                        "Verify unit conversion consistency, delivery invoices, and storage temperature logs."
                    ),
                }
            )

    return anomalies

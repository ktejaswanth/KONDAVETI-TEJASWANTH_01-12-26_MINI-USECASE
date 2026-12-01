from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from xgboost import XGBRegressor

from ..config import settings


def forecast_meal_demand(
    meal_records: list[dict[str, Any]],
    menu_items: list[dict[str, Any]],
    horizon_days: int = 7,
) -> dict[str, Any]:
    """
    Trains an XGBoost demand forecasting model on historical meal_records
    and produces per-menu-item daily predictions for 7, 14, or 30 days.
    Explicitly flags insufficient historical data instead of pretending high accuracy.
    """
    if horizon_days not in (7, 14, 30):
        horizon_days = 7

    if not menu_items:
        return {
            "model_name": "xgboost_demand_v1",
            "insufficient_data": True,
            "data_points_used": 0,
            "model_metrics": {"reason": "No active menu items found."},
            "predictions": [],
        }

    df = pd.DataFrame(meal_records)
    if df.empty:
        return {
            "model_name": "xgboost_demand_v1",
            "insufficient_data": True,
            "data_points_used": 0,
            "model_metrics": {
                "reason": f"At least {settings.min_forecast_history_days} days of meal sales records are needed to train XGBoost."
            },
            "predictions": [],
        }

    df["service_date"] = pd.to_datetime(df["service_date"])
    df["quantity_sold"] = pd.to_numeric(df["quantity_sold"], errors="coerce").fillna(0.0)
    df["is_holiday"] = df.get("is_holiday", pd.Series(False, index=df.index)).astype(int)

    # Aggregate daily sales per menu_item_id
    daily = (
        df.groupby(["menu_item_id", "service_date"], as_index=False)
        .agg(quantity_sold=("quantity_sold", "sum"), is_holiday=("is_holiday", "max"))
        .sort_values(["menu_item_id", "service_date"])
    )

    unique_days = daily["service_date"].nunique()
    insufficient = unique_days < settings.min_forecast_history_days

    # Map menu_item_id -> integer index
    item_ids = [item["id"] for item in menu_items]
    item_to_idx = {mid: idx for idx, mid in enumerate(item_ids)}
    daily = daily[daily["menu_item_id"].isin(item_to_idx)].copy()

    if daily.empty:
        return {
            "model_name": "xgboost_demand_v1",
            "insufficient_data": True,
            "data_points_used": 0,
            "model_metrics": {"reason": "No matching menu item history found."},
            "predictions": [],
        }

    # Feature engineering
    daily["item_idx"] = daily["menu_item_id"].map(item_to_idx)
    daily["dow"] = daily["service_date"].dt.dayofweek
    daily["is_weekend"] = (daily["dow"] >= 5).astype(int)
    daily["month"] = daily["service_date"].dt.month
    daily["day_of_month"] = daily["service_date"].dt.day
    min_date = daily["service_date"].min()
    daily["trend_day"] = (daily["service_date"] - min_date).dt.days

    # Per-item lags and rolling means
    daily["lag_1"] = daily.groupby("menu_item_id")["quantity_sold"].shift(1)
    daily["lag_7"] = daily.groupby("menu_item_id")["quantity_sold"].shift(7)
    daily["rolling_7"] = (
        daily.groupby("menu_item_id")["quantity_sold"]
        .transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
    )
    item_means = daily.groupby("menu_item_id")["quantity_sold"].mean().to_dict()
    daily["lag_1"] = daily["lag_1"].fillna(daily["menu_item_id"].map(item_means))
    daily["lag_7"] = daily["lag_7"].fillna(daily["menu_item_id"].map(item_means))
    daily["rolling_7"] = daily["rolling_7"].fillna(daily["menu_item_id"].map(item_means))

    feature_cols = [
        "item_idx",
        "dow",
        "is_weekend",
        "month",
        "day_of_month",
        "trend_day",
        "is_holiday",
        "lag_1",
        "lag_7",
        "rolling_7",
    ]

    X = daily[feature_cols].to_numpy(dtype=float)
    y = daily["quantity_sold"].to_numpy(dtype=float)

    # Validation split on latest 20% of dates when enough points exist
    metrics: dict[str, Any] = {
        "unique_history_days": int(unique_days),
        "training_rows": int(len(daily)),
    }
    residual_std = float(np.std(y)) if len(y) > 1 else 2.0

    if len(daily) >= 20:
        split_idx = int(len(daily) * 0.8)
        X_train, X_val = X[:split_idx], X[split_idx:]
        y_train, y_val = y[:split_idx], y[split_idx:]
        val_model = XGBRegressor(
            n_estimators=120,
            max_depth=4,
            learning_rate=0.08,
            subsample=0.85,
            random_state=42,
        )
        val_model.fit(X_train, y_train)
        val_preds = np.clip(val_model.predict(X_val), 0, None)
        mae = float(mean_absolute_error(y_val, val_preds))
        rmse = float(root_mean_squared_error(y_val, val_preds))
        non_zero = y_val > 0
        mape = (
            float(np.mean(np.abs((y_val[non_zero] - val_preds[non_zero]) / y_val[non_zero])) * 100.0)
            if np.any(non_zero)
            else None
        )
        residual_std = max(1.0, float(np.std(y_val - val_preds)))
        metrics.update(
            {
                "mae": round(mae, 2),
                "rmse": round(rmse, 2),
                "mape_pct": round(mape, 2) if mape is not None else None,
            }
        )
    else:
        metrics["note"] = "Validation metrics unavailable due to small historical sample size."

    # Fit final XGBoost regressor on full history
    model = XGBRegressor(
        n_estimators=140,
        max_depth=4,
        learning_rate=0.08,
        subsample=0.85,
        random_state=42,
    )
    model.fit(X, y)

    # Recursive multi-step forecast starting tomorrow
    last_date = daily["service_date"].max().date()
    start_date = max(date.today() + timedelta(days=1), last_date + timedelta(days=1))

    # Maintain rolling history buffer per menu item
    history_buffers: dict[str, list[float]] = {}
    for mid in item_ids:
        item_series = daily[daily["menu_item_id"] == mid]["quantity_sold"].tolist()
        history_buffers[mid] = item_series[-14:] if item_series else [0.0]

    predictions: list[dict[str, Any]] = []
    for day_offset in range(horizon_days):
        f_date = start_date + timedelta(days=day_offset)
        dow = f_date.weekday()
        is_weekend = 1 if dow >= 5 else 0
        trend_day = (pd.Timestamp(f_date) - min_date).days

        for item in menu_items:
            mid = item["id"]
            buf = history_buffers[mid]
            lag_1 = buf[-1] if buf else 0.0
            lag_7 = buf[-7] if len(buf) >= 7 else float(np.mean(buf))
            rolling_7 = float(np.mean(buf[-7:])) if buf else 0.0

            row = np.array(
                [
                    [
                        item_to_idx[mid],
                        dow,
                        is_weekend,
                        f_date.month,
                        f_date.day,
                        trend_day,
                        0,
                        lag_1,
                        lag_7,
                        rolling_7,
                    ]
                ],
                dtype=float,
            )

            pred = float(max(0.0, model.predict(row)[0]))
            margin = 1.28 * residual_std  # ~80% interval
            lower = max(0.0, pred - margin)
            upper = pred + margin
            conf = 0.45 if insufficient else round(max(0.5, min(0.95, 1.0 - (residual_std / max(1.0, pred + 5.0)))), 4)

            predictions.append(
                {
                    "menu_item_id": mid,
                    "menu_item_name": item.get("name", ""),
                    "forecast_date": f_date.isoformat(),
                    "predicted_servings": round(pred, 2),
                    "lower_bound_servings": round(lower, 2),
                    "upper_bound_servings": round(upper, 2),
                    "confidence_score": conf,
                }
            )
            buf.append(pred)

    return {
        "model_name": "xgboost_demand_v1",
        "insufficient_data": insufficient,
        "data_points_used": int(len(daily)),
        "model_metrics": metrics,
        "predictions": predictions,
    }

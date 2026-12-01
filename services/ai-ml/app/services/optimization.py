from __future__ import annotations

from typing import Any

import numpy as np
from scipy.optimize import linprog


def optimize_preparation_plan(
    forecast_items: list[dict[str, Any]],
    recipes: list[dict[str, Any]],
    inventory: list[dict[str, Any]],
    waste_rates_by_item: dict[str, float],
) -> dict[str, Any]:
    """
    Uses linear programming (SciPy linprog) to determine recommended preparation
    servings per menu item, balancing predicted demand against ingredient stock
    constraints and historical leftover waste rates.
    """
    if not forecast_items:
        return {"items": [], "ingredient_requirements": [], "optimization_notes": "No forecast items supplied."}

    stock_map: dict[str, dict[str, Any]] = {
        inv["ingredient_id"]: {
            "available": float(inv.get("quantity_on_hand", 0.0)),
            "name": inv.get("ingredient_name", "Unknown"),
            "unit": inv.get("unit", "kg"),
        }
        for inv in inventory
    }

    # Group recipes by menu_item_id
    recipe_by_item: dict[str, list[dict[str, Any]]] = {}
    for rec in recipes:
        recipe_by_item.setdefault(rec["menu_item_id"], []).append(rec)

    n = len(forecast_items)
    # Decision variable x_i = servings to prepare for item i
    # Maximize sum((1 - waste_rate_i) * x_i) subject to x_i <= upper_target_i and ingredient stock constraints
    c = np.array([-(1.0 - min(0.5, float(waste_rates_by_item.get(item["menu_item_id"], 0.05)))) for item in forecast_items])

    bounds = []
    for item in forecast_items:
        demand = float(item.get("predicted_servings", 0.0))
        waste_rate = float(waste_rates_by_item.get(item["menu_item_id"], 0.0))
        # Trim overproduction buffer when waste rate is high
        safety_factor = 1.05 if waste_rate < 0.08 else 0.95
        upper = max(0.0, round(demand * safety_factor))
        bounds.append((0.0, upper))

    A_ub = []
    b_ub = []
    for ing_id, stock_info in stock_map.items():
        row = []
        has_usage = False
        for item in forecast_items:
            qty_needed = 0.0
            for rec in recipe_by_item.get(item["menu_item_id"], []):
                if rec["ingredient_id"] == ing_id:
                    qty_needed += float(rec["quantity_per_serving"]) * (1.0 + float(rec.get("prep_loss_factor", 0.0)))
                    has_usage = True
            row.append(qty_needed)
        if has_usage:
            A_ub.append(row)
            b_ub.append(max(0.0, stock_info["available"]))

    res = linprog(
        c=c,
        A_ub=np.array(A_ub) if A_ub else None,
        b_ub=np.array(b_ub) if b_ub else None,
        bounds=bounds,
        method="highs",
    )

    if res.success:
        prep_quantities = [max(0, int(round(val))) for val in res.x]
        notes = "Optimized using HiGHS linear solver respecting ingredient inventory caps and waste-adjusted demand."
    else:
        prep_quantities = [max(0, int(round(b[1]))) for b in bounds]
        notes = "Used demand-capped fallback heuristic because inventory constraints were infeasible."

    planned_items = []
    ingredient_totals: dict[str, dict[str, Any]] = {}

    for item, rec_qty in zip(forecast_items, prep_quantities):
        mid = item["menu_item_id"]
        demand = float(item.get("predicted_servings", 0.0))
        waste_rate = float(waste_rates_by_item.get(mid, 0.0))
        risk = "high" if waste_rate >= 0.15 else "medium" if waste_rate >= 0.08 else "low"

        planned_items.append(
            {
                "menu_item_id": mid,
                "menu_item_name": item.get("menu_item_name", ""),
                "predicted_demand_servings": round(demand, 2),
                "recommended_prep_servings": rec_qty,
                "expected_leftover_risk": risk,
            }
        )

        for rec in recipe_by_item.get(mid, []):
            ing_id = rec["ingredient_id"]
            req_qty = rec_qty * float(rec["quantity_per_serving"]) * (1.0 + float(rec.get("prep_loss_factor", 0.0)))
            if ing_id not in ingredient_totals:
                inv = stock_map.get(ing_id, {"available": 0.0, "name": rec.get("ingredient_name", "Unknown"), "unit": rec.get("unit", "kg")})
                ingredient_totals[ing_id] = {
                    "ingredient_id": ing_id,
                    "ingredient_name": inv["name"],
                    "unit": inv["unit"],
                    "required_quantity": 0.0,
                    "available_quantity": inv["available"],
                }
            ingredient_totals[ing_id]["required_quantity"] += req_qty

    for tot in ingredient_totals.values():
        tot["required_quantity"] = round(tot["required_quantity"], 3)
        tot["shortfall"] = round(max(0.0, tot["required_quantity"] - tot["available_quantity"]), 3)

    return {
        "items": planned_items,
        "ingredient_requirements": list(ingredient_totals.values()),
        "optimization_notes": notes,
    }

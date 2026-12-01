// Deterministic restaurant operations, inventory, cost & sustainability calculations.
// All financial and inventory figures originate from database numbers and these formulas.

export interface IngredientUsageInput {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  unitCost: number;
  quantityPerServing: number;
  prepLossFactor: number;
  availableStock: number;
  incomingStock: number;
  safetyStock: number;
}

export interface ReplenishmentResult {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  expectedUsage: number;
  availableStock: number;
  incomingStock: number;
  safetyStock: number;
  suggestedReplenishment: number;
  estimatedOrderCost: number;
  daysRemaining: number | null;
  status: "critical" | "low" | "healthy" | "overstocked";
}

/**
 * Waste Cost = Wasted Quantity * Unit Cost
 */
export function calculateWasteCost(
  wastedQuantity: number,
  unitCost: number
): number {
  if (wastedQuantity < 0 || unitCost < 0) return 0;
  return Number((wastedQuantity * unitCost).toFixed(2));
}

/**
 * Cost Per Serving = Total Recipe Ingredient Cost / Standard Servings
 */
export function calculateCostPerServing(
  recipeItems: Array<{ quantityPerServing: number; unitCost: number; prepLossFactor?: number }>,
  standardServings = 1
): number {
  if (standardServings <= 0) return 0;
  const totalCost = recipeItems.reduce((sum, item) => {
    const lossMultiplier = 1 + Math.max(0, Math.min(0.95, item.prepLossFactor ?? 0));
    return sum + item.quantityPerServing * lossMultiplier * item.unitCost;
  }, 0);
  return Number((totalCost / standardServings).toFixed(2));
}

/**
 * Expected Stock Usage = Forecasted Meal Demand * Ingredient Quantity Per Recipe
 * Suggested Replenishment = max(0, Expected Usage + Safety Stock - Available Stock - Incoming Stock)
 */
export function calculateReplenishment(
  forecastedServings: number,
  ingredient: IngredientUsageInput,
  forecastHorizonDays = 7
): ReplenishmentResult {
  const lossMultiplier = 1 + Math.max(0, Math.min(0.95, ingredient.prepLossFactor || 0));
  const expectedUsage = Number(
    (forecastedServings * ingredient.quantityPerServing * lossMultiplier).toFixed(4)
  );

  const effectiveAvailable = ingredient.availableStock + ingredient.incomingStock;
  const suggestedReplenishment = Number(
    Math.max(0, expectedUsage + ingredient.safetyStock - effectiveAvailable).toFixed(4)
  );

  const dailyUsage = forecastHorizonDays > 0 ? expectedUsage / forecastHorizonDays : 0;
  const daysRemaining =
    dailyUsage > 0 ? Number((ingredient.availableStock / dailyUsage).toFixed(1)) : null;

  let status: ReplenishmentResult["status"] = "healthy";
  if (ingredient.availableStock <= 0 || (daysRemaining !== null && daysRemaining < 2)) {
    status = "critical";
  } else if (
    ingredient.availableStock < ingredient.safetyStock ||
    suggestedReplenishment > 0
  ) {
    status = "low";
  } else if (
    dailyUsage > 0 &&
    ingredient.availableStock > expectedUsage * 2.5 + ingredient.safetyStock
  ) {
    status = "overstocked";
  }

  return {
    ingredientId: ingredient.ingredientId,
    ingredientName: ingredient.ingredientName,
    unit: ingredient.unit,
    expectedUsage,
    availableStock: ingredient.availableStock,
    incomingStock: ingredient.incomingStock,
    safetyStock: ingredient.safetyStock,
    suggestedReplenishment,
    estimatedOrderCost: Number((suggestedReplenishment * ingredient.unitCost).toFixed(2)),
    daysRemaining,
    status,
  };
}

/**
 * Sustainability calculation using configurable conversion factors.
 * Explicitly separates measured waste reduction from estimated CO2e / water savings.
 */
export function calculateSustainabilityImpact(params: {
  baselineWasteKg: number;
  actualWasteKg: number;
  co2eFactorKgPerKgWaste: number;
  waterFactorLitersPerKgWaste?: number;
}) {
  const foodSavedKg = Number(
    Math.max(0, params.baselineWasteKg - params.actualWasteKg).toFixed(3)
  );
  const wasteReductionPct =
    params.baselineWasteKg > 0
      ? Number(((foodSavedKg / params.baselineWasteKg) * 100).toFixed(1))
      : 0;
  const estimatedCo2eAvoidedKg = Number(
    (foodSavedKg * params.co2eFactorKgPerKgWaste).toFixed(3)
  );
  const waterFactor = params.waterFactorLitersPerKgWaste ?? 1000;
  const estimatedWaterSavedLiters = Number((foodSavedKg * waterFactor).toFixed(1));

  return {
    foodSavedKg,
    wasteReductionPct,
    estimatedCo2eAvoidedKg,
    estimatedWaterSavedLiters,
    isEstimatedEnvironmentalImpact: true,
  };
}

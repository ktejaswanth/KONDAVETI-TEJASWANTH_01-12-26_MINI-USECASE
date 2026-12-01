import { describe, expect, it } from "vitest";
import {
  calculateCostPerServing,
  calculateReplenishment,
  calculateSustainabilityImpact,
  calculateWasteCost,
} from "@/lib/calculations/operations";

describe("Deterministic Restaurant Calculations", () => {
  it("calculates waste cost accurately", () => {
    expect(calculateWasteCost(3.5, 4.2)).toBe(14.7);
    expect(calculateWasteCost(-1, 5)).toBe(0);
  });

  it("calculates recipe cost per serving including prep loss factor", () => {
    const cost = calculateCostPerServing(
      [
        { quantityPerServing: 0.2, unitCost: 3.0, prepLossFactor: 0.1 }, // 0.66
        { quantityPerServing: 0.15, unitCost: 8.0, prepLossFactor: 0.0 }, // 1.20
      ],
      1
    );
    expect(cost).toBe(1.86);
  });

  it("computes replenishment as max(0, expected + safety - available - incoming)", () => {
    const rep = calculateReplenishment(
      100,
      {
        ingredientId: "ing-1",
        ingredientName: "Basmati Rice",
        unit: "kg",
        unitCost: 2.5,
        quantityPerServing: 0.15,
        prepLossFactor: 0,
        availableStock: 8,
        incomingStock: 5,
        safetyStock: 10,
      },
      7
    );
    // expected = 15, + safety 10 = 25, - (8 + 5) = 12
    expect(rep.expectedUsage).toBe(15);
    expect(rep.suggestedReplenishment).toBe(12);
    expect(rep.estimatedOrderCost).toBe(30);
    expect(rep.status).toBe("low");
  });

  it("marks sustainability environmental estimates clearly", () => {
    const res = calculateSustainabilityImpact({
      baselineWasteKg: 150,
      actualWasteKg: 110,
      co2eFactorKgPerKgWaste: 2.5,
    });
    expect(res.foodSavedKg).toBe(40);
    expect(res.estimatedCo2eAvoidedKg).toBe(100);
    expect(res.isEstimatedEnvironmentalImpact).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { isWearableProduct, physicalRealismRequirement } from "./studio-prompt";

describe("vídeos com pessoas: realismo físico", () => {
  it("reconhece roupa e calçado pelo nome ou categoria", () => {
    expect(isWearableProduct({ name: "Casaco de malha com fecho" })).toBe(true);
    expect(isWearableProduct({ name: "Half-zip", category: "Camisolas" })).toBe(true);
    expect(isWearableProduct({ name: "Ténis brancos" })).toBe(true);
    expect(isWearableProduct({ name: "Sérum facial", category: "Beleza" })).toBe(false);
    expect(isWearableProduct(null)).toBe(false);
  });
  it("na roupa proíbe mexer no fecho e as mãos atravessarem objetos", () => {
    const r = physicalRealismRequirement(true);
    expect(r).toMatch(/never pass through/);
    expect(r).toMatch(/zips, unzips/);
  });
});

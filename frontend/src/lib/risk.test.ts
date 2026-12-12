import { describe, expect, it } from "vitest";
import { RISK_LEVELS, RISK_META, levelFromLabel } from "./risk";

describe("risk metadata", () => {
  it("covers every level from Low to No Travel", () => {
    expect(RISK_LEVELS).toEqual([0, 1, 2, 3, 4]);
    expect(RISK_LEVELS.map((l) => RISK_META[l].label)).toEqual([
      "Low",
      "Moderate",
      "High",
      "Severe",
      "No Travel",
    ]);
  });

  it("gives each level a distinct colour and an RGB triple for deck.gl", () => {
    const colors = new Set(RISK_LEVELS.map((l) => RISK_META[l].color));
    expect(colors.size).toBe(5);
    for (const l of RISK_LEVELS) {
      expect(RISK_META[l].rgb).toHaveLength(3);
    }
  });

  it("maps API labels to levels", () => {
    expect(levelFromLabel("no_travel")).toBe(4);
    expect(levelFromLabel("moderate")).toBe(1);
  });
});

import type { RiskLabel, RiskLevel } from "../types";

type RGB = [number, number, number];

interface RiskMeta {
  label: string;
  color: string;
  rgb: RGB;
}

export const RISK_LEVELS: RiskLevel[] = [0, 1, 2, 3, 4];

// Ordered light → dark as well as by hue, so levels stay distinguishable for
// colour-blind users; labels always accompany colour in the UI.
export const RISK_META: Record<RiskLevel, RiskMeta> = {
  0: { label: "Low", color: "#16a34a", rgb: [22, 163, 74] },
  1: { label: "Moderate", color: "#eab308", rgb: [234, 179, 8] },
  2: { label: "High", color: "#f97316", rgb: [249, 115, 22] },
  3: { label: "Severe", color: "#dc2626", rgb: [220, 38, 38] },
  4: { label: "No Travel", color: "#6b21a8", rgb: [107, 33, 168] },
};

const LABEL_TO_LEVEL: Record<RiskLabel, RiskLevel> = {
  low: 0,
  moderate: 1,
  high: 2,
  severe: 3,
  no_travel: 4,
};

export const levelFromLabel = (label: RiskLabel): RiskLevel => LABEL_TO_LEVEL[label];

/** Heatmap colours for intensity 0–4 (low intensity nearly transparent). */
export const HEATMAP_COLOR_RANGE: [number, number, number, number][] = [
  [22, 163, 74, 25],
  [132, 204, 22, 90],
  [234, 179, 8, 140],
  [249, 115, 22, 170],
  [220, 38, 38, 200],
  [107, 33, 168, 220],
];

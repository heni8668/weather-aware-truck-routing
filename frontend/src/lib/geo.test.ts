import { describe, expect, it } from "vitest";
import type { Checkpoint, RiskLevel } from "../types";
import { boundsOf, splitPathByStretches } from "./geo";

function cp(mile: number, level: RiskLevel): Checkpoint {
  return {
    mile, level, lat: 0, lng: 0, eta: "", level_label: "low", drivers: [], stretch_miles: 0,
    wind_mph: 0, gust_mph: 0, rain_in_hr: 0, snow_in_hr: 0, temp_f: 0, weather_code: 0,
  };
}

// Straight line north along lng 0: ~69 miles per degree of latitude.
const PATH: [number, number][] = Array.from({ length: 101 }, (_, i) => [0, i * 0.01]);

describe("splitPathByStretches", () => {
  it("cuts the path at midpoints between checkpoints and colours each piece", () => {
    const total = 69.1; // ~1 degree
    const segments = splitPathByStretches(PATH, total, [cp(0, 0), cp(25, 3), cp(50, 1), cp(total, 0)]);

    expect(segments.map((s) => s.level)).toEqual([0, 3, 1, 0]);
    // First stretch ends at mile 12.5 → latitude ≈ 12.5 / 69.1
    const firstEnd = segments[0].path[segments[0].path.length - 1];
    expect(firstEnd[1]).toBeCloseTo(12.5 / total, 2);
  });

  it("produces contiguous segments that cover the whole path", () => {
    const segments = splitPathByStretches(PATH, 69.1, [cp(0, 0), cp(30, 2), cp(69.1, 4)]);

    expect(segments[0].path[0]).toEqual(PATH[0]);
    expect(segments[segments.length - 1].path.at(-1)).toEqual(PATH.at(-1));
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i].path[0]).toEqual(segments[i - 1].path.at(-1));
    }
  });

  it("returns the whole path as one segment when there are no checkpoints", () => {
    const segments = splitPathByStretches(PATH, 69.1, []);
    expect(segments).toHaveLength(1);
    expect(segments[0].path).toHaveLength(PATH.length);
  });
});

describe("boundsOf", () => {
  it("finds the south-west and north-east corners", () => {
    expect(boundsOf([[-100, 30], [-95, 40], [-105, 35]])).toEqual({ west: -105, south: 30, east: -95, north: 40 });
  });
});

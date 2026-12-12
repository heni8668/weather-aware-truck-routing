import { describe, expect, it } from "vitest";
import type { Checkpoint, RouteInfo, RouteSummary, Trip } from "../types";
import { formatRiskMiles, recommendationHeading, routeRows, shortPlace } from "./routesTable";

const route = (id: string): RouteInfo => ({
  id,
  label: `Route ${id}`,
  description: "I-35 N",
  polyline: "",
  distance_miles: 100,
  duration_s: 3600,
});

const summary = (id: string): RouteSummary => ({
  route_id: id,
  distance_miles: 100,
  duration_s: 3600,
  miles_by_level: { low: 100, moderate: 0, high: 0, severe: 0, no_travel: 0 },
  avg_risk: 0,
  worst_level: 0,
});

const interval = {
  checkpoints: { A: [] as Checkpoint[], B: [] as Checkpoint[] },
  summaries: { A: summary("A"), B: summary("B") },
  recommendation: { route_id: "B", ranking: ["B", "A"], reason: "", safe: true },
};

const trip = {
  id: "t1",
  created_at: "",
  origin: { label: "Dallas, TX, USA", lat: 0, lng: 0 },
  destination: { label: "Denver, CO, USA", lat: 1, lng: 1 },
  departure_time: "",
  load_weight_lb: 40000,
  result: { generated_at: "", routes: [route("A"), route("B")], intervals: { "10": interval, "25": interval, "50": interval } },
} satisfies Trip;

describe("formatRiskMiles", () => {
  it("shows a dash for zero", () => expect(formatRiskMiles(0)).toBe("—"));
  it("keeps one decimal below 10", () => expect(formatRiskMiles(4.26)).toBe("4.3"));
  it("rounds from 10 up", () => expect(formatRiskMiles(12.6)).toBe("13"));
});

describe("routeRows", () => {
  it("orders rows by the recommendation ranking", () => {
    const rows = routeRows(trip, 25);
    expect(rows.map((r) => r.route.id)).toEqual(["B", "A"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
    expect(rows.map((r) => r.recommended)).toEqual([true, false]);
    expect(rows[0].summary).toBe(interval.summaries.B);
  });
});

describe("shortPlace", () => {
  it("keeps the text before the first comma", () => expect(shortPlace("Dallas, TX, USA")).toBe("Dallas"));
});

describe("recommendationHeading", () => {
  it("calls the pick recommended when a safe route exists", () => {
    expect(recommendationHeading(true)).toEqual({ title: "Recommended", safe: true });
  });
  it("never calls a route that crosses No Travel recommended", () => {
    expect(recommendationHeading(false)).toEqual({ title: "Least exposure", safe: false });
  });
});

// Mirrors of the Django API's JSON. Coordinates from the API are lat/lng;
// deck.gl layers use [lng, lat] (see lib/polyline.ts).

export type RiskLevel = 0 | 1 | 2 | 3 | 4;
export type RiskLabel = "low" | "moderate" | "high" | "severe" | "no_travel";
export type Interval = 10 | 25 | 50;
export const INTERVALS: Interval[] = [10, 25, 50];

export interface Place {
  label: string;
  lat: number;
  lng: number;
}

export interface TripRequest {
  origin: Place;
  destination: Place;
  departure_time: string; // ISO 8601 with offset
  load_weight_lb: number;
}

export interface RouteInfo {
  id: string;
  label: string;
  description: string;
  polyline: string; // Google encoded polyline
  distance_miles: number;
  duration_s: number;
}

export interface Checkpoint {
  mile: number;
  lat: number;
  lng: number;
  eta: string;
  level: RiskLevel;
  level_label: RiskLabel;
  drivers: string[];
  stretch_miles: number;
  wind_mph: number;
  gust_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  temp_f: number;
  weather_code: number;
}

export interface RouteSummary {
  route_id: string;
  distance_miles: number;
  duration_s: number;
  miles_by_level: Record<RiskLabel, number>;
  avg_risk: number;
  worst_level: RiskLevel;
}

export interface Recommendation {
  route_id: string;
  ranking: string[];
  reason: string;
  safe: boolean;
}

export interface IntervalResult {
  checkpoints: Record<string, Checkpoint[]>;
  summaries: Record<string, RouteSummary>;
  recommendation: Recommendation;
}

export interface PlanResult {
  generated_at: string;
  routes: RouteInfo[];
  intervals: Record<`${Interval}`, IntervalResult>;
}

export interface TripListItem {
  id: string;
  created_at: string;
  origin: Place;
  destination: Place;
  departure_time: string;
  load_weight_lb: number;
}

export interface Trip extends TripListItem {
  result: PlanResult;
}

export interface Heatmap {
  points: [number, number][]; // [lat, lng]
  times: string[]; // 49 hourly ISO timestamps
  values: number[][]; // values[hour][pointIndex], 0–4
}

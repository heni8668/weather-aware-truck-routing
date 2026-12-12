import type { Checkpoint, RiskLevel } from "../types";

export type LngLat = [number, number];

export interface PathSegment {
  path: LngLat[];
  level: RiskLevel;
}

const EARTH_RADIUS_MILES = 3958.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function haversineMiles([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const h =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

const lerp = (a: LngLat, b: LngLat, t: number): LngLat => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * Split a route path into stretches coloured by checkpoint risk. Each
 * checkpoint owns the road from the midpoint with its previous checkpoint to
 * the midpoint with its next one — the same rule the backend uses for miles.
 * Checkpoint miles are road miles; they are scaled onto the path's length.
 */
export function splitPathByStretches(path: LngLat[], totalMiles: number, checkpoints: Checkpoint[]): PathSegment[] {
  if (checkpoints.length === 0 || path.length < 2) return [{ path, level: 0 }];

  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + haversineMiles(path[i - 1], path[i]));
  const scale = totalMiles > 0 ? cum[cum.length - 1] / totalMiles : 0;

  // Path distance where each checkpoint's stretch ends (last one ends at the path end).
  const ends = checkpoints.map((c, i) =>
    i === checkpoints.length - 1 ? Infinity : ((c.mile + checkpoints[i + 1].mile) / 2) * scale,
  );

  const segments: PathSegment[] = [];
  let current: LngLat[] = [path[0]];
  let k = 0;
  for (let i = 1; i < path.length; i++) {
    while (k < ends.length - 1 && ends[k] <= cum[i]) {
      const span = cum[i] - cum[i - 1];
      const cut = span > 0 ? lerp(path[i - 1], path[i], (ends[k] - cum[i - 1]) / span) : path[i];
      current.push(cut);
      segments.push({ path: current, level: checkpoints[k].level });
      current = [cut];
      k++;
    }
    current.push(path[i]);
  }
  segments.push({ path: current, level: checkpoints[k].level });
  return segments.filter((s) => s.path.length >= 2);
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export function boundsOf(points: LngLat[]): Bounds {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const [lng, lat] of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return { west, south, east, north };
}

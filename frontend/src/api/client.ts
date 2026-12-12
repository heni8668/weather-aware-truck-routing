import type { Heatmap, Trip, TripListItem, TripRequest } from "../types";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function firstMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if (typeof record.detail === "string") return record.detail;
  for (const [field, value] of Object.entries(record)) {
    const text = Array.isArray(value) ? value[0] : typeof value === "object" ? firstMessage(value) : value;
    if (typeof text === "string") return field === "non_field_errors" ? text : `${field.replace(/_/g, " ")}: ${text}`;
  }
  return null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, firstMessage(body) ?? `Request failed (${response.status}).`);
  }
  return body as T;
}

export const planTrip = (req: TripRequest) =>
  request<Trip>("/api/trips/", { method: "POST", body: JSON.stringify(req) });

export const getTrip = (id: string) => request<Trip>(`/api/trips/${id}/`);

export const listTrips = () => request<TripListItem[]>("/api/trips/");

export const getHeatmap = (id: string) => request<Heatmap>(`/api/trips/${id}/heatmap/`);

export const getHealth = () => request<{ status: string }>("/api/health/");

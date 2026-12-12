# Weather-Aware Truck Routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A hosted React + Django app that returns 3 truck routes, scores weather risk at
checkpoints using the truck's ETA, recommends the safest route, and shows routes,
checkpoints and a 0–48 h corridor heatmap on a Google map.

**Architecture:** Django REST API with pure, tested domain services (geo, risk,
recommend) and thin upstream clients (Google Routes, Open-Meteo) orchestrated by a
planner; every plan is saved in Postgres. React SPA renders Google Maps with deck.gl
overlays; the heatmap's 49 hourly frames arrive in one payload so the slider never
hits the network.

**Tech Stack:** Django 6.1, DRF, psycopg 3, dj-database-url, requests, pytest;
React 19, TypeScript, Vite, Tailwind v4, TanStack Query, React Router,
@vis.gl/react-google-maps, deck.gl 9, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-weather-aware-truck-routing-design.md`

## Global Constraints

- Risk bands, load rules, ranking key exactly as spec §3.1, §3.2, §3.5. Shared band edge → higher band; top edges: rain > 1.00, snow > 3.0 for No Travel.
- Level scores: Low 0, Moderate 1, High 2, Severe 3, No Travel 4. Labels: `low`, `moderate`, `high`, `severe`, `no_travel`.
- Ranking key `(no_travel_miles, severe_miles, high_miles, avg_risk, duration_s)`, miles rounded to 0.1 and avg_risk to 0.01 before comparing.
- Intervals: exactly `10`, `25`, `50` miles, all computed per request.
- Heatmap: 49 hourly frames, hour 0 = departure hour; ≤ 400 points.
- Validation: departure from now − 1 h to now + 7 days; load 1–150,000 lb; origin ≠ destination.
- Errors: 400 validation, 422 no route, 502 upstream failure; JSON body `{"detail": "<readable message>"}`.
- Secrets only via env: `GOOGLE_MAPS_API_KEY` (backend), `VITE_GOOGLE_MAPS_API_KEY`, `VITE_API_BASE_URL` (frontend). No key in git.
- Backend commands run from `backend/` with `.venv/Scripts/python`; frontend from `frontend/`.
- Deviation from spec §3.4 (builder's call): weather is fetched for the union of checkpoint positions of the three intervals rather than a 5-mile grid — same results, fewer points.

## Review Focus

1. Departure time "now" or a few minutes past → Google rejects past `departureTime`; the client must omit it (route still computed). Test in Task 5.
2. Very short trip (< 10 miles) → checkpoints are just start and end, stretch miles still sum to the route length, heatmap still renders. Tests in Tasks 6 and 8.
3. Departure entered with a timezone offset (driver's local time) → stored/compared in UTC; a naive datetime is rejected. Test in Task 8.
4. Bad/missing Google key or Open-Meteo outage → 502 with readable message, never a 500 page. Test in Task 8.
5. Destination unreachable by road (e.g. another continent) → 422 "No drivable route found". Test in Task 8.

---

## Backend

### Task 1: Postgres + TripPlan model

**Files:**
- Create: `docker-compose.yml`, `backend/routing/models.py`, `backend/routing/migrations/` (generated), `backend/routing/tests/test_models.py`
- Modify: `backend/config/settings.py` (DATABASES), `backend/.env.example`, `backend/requirements.txt`, `README.md` (DB start command)

**Interfaces:**
- Produces: `TripPlan` with fields `id: UUID (pk, default uuid4)`, `created_at: DateTimeField(auto_now_add)`, `origin: JSONField` (`{"label","lat","lng"}`), `destination: JSONField`, `departure_time: DateTimeField`, `load_weight_lb: PositiveIntegerField`, `result: JSONField`, `heatmap: JSONField(null=True)`. `Meta.ordering = ["-created_at"]`.

- [ ] **Step 1:** `docker-compose.yml` with service `db`: `postgres:17`, env `POSTGRES_DB=truck_routing`, `POSTGRES_USER=truck`, `POSTGRES_PASSWORD=truck`, port `5432:5432`, named volume. Run `docker compose up -d db`. Expected: container healthy.
- [ ] **Step 2:** `pip install "psycopg[binary]" dj-database-url`, refreeze requirements. In settings: `DATABASES = {"default": dj_database_url.config(default="postgres://truck:truck@localhost:5432/truck_routing", conn_max_age=600)}`. Add `DATABASE_URL` to `.env.example`.
- [ ] **Step 3: failing test** `test_trip_plan_roundtrip` (`@pytest.mark.django_db`): create with `result={"routes": []}`, reload, assert `isinstance(plan.id, uuid.UUID)`, `plan.heatmap is None`, `plan.result == {"routes": []}`.
- [ ] **Step 4:** Run `pytest routing/tests/test_models.py` → FAIL (no model).
- [ ] **Step 5:** Write model, `manage.py makemigrations routing`, `migrate`.
- [ ] **Step 6:** Run `pytest` → all PASS.
- [ ] **Step 7:** Commit `feat(api): add Postgres and TripPlan model`.

### Task 2: Geometry helpers

**Files:** Create `backend/routing/services/__init__.py`, `backend/routing/services/geo.py`, `backend/routing/tests/test_geo.py`

**Interfaces — Produces:**
- `LatLng = tuple[float, float]`
- `decode_polyline(encoded: str) -> list[LatLng]` (Google encoded polyline, precision 5)
- `haversine_miles(a: LatLng, b: LatLng) -> float` (Earth radius 3958.8 mi)
- `cumulative_miles(points: list[LatLng]) -> list[float]` (first element 0.0)
- `point_at_mile(points: list[LatLng], cum: list[float], mile: float) -> LatLng` (linear interpolation; clamps to ends)
- `checkpoint_miles(total_miles: float, interval: float) -> list[float]` → `[0, i, 2i, …, total]`, no duplicate when total is a multiple; total appended last
- `stretch_miles(positions: list[float]) -> list[float]` → each position owns midpoint-to-midpoint; sum == last − first
- `corridor_grid(routes: list[list[LatLng]], buffer_km: float = 30, max_distance_km: float = 40, max_points: int = 400) -> list[LatLng]`

- [ ] **Step 1: failing tests:**
  - `decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@") == [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]`
  - `haversine_miles((32.7767,-96.7970),(39.7392,-104.9903))` ≈ 663.0 ± 2 (Dallas–Denver)
  - `checkpoint_miles(60, 25) == [0, 25, 50, 60]`; `checkpoint_miles(50, 25) == [0, 25, 50]`; `checkpoint_miles(7, 10) == [0, 7]`
  - `stretch_miles([0, 25, 50, 60]) == [12.5, 25, 17.5, 5]` and sum == 60
  - `point_at_mile` at mile 0 returns first point; beyond total returns last point; halfway along a 2-point line returns midpoint (± 1e-6)
  - `corridor_grid` for one straight 300-mile route: `0 < len <= 400` and every point within 40 km of the route
- [ ] **Step 2:** Run `pytest routing/tests/test_geo.py` → FAIL.
- [ ] **Step 3:** Implement. `corridor_grid`: buffered bbox; choose square spacing so the bbox has ≈ `max_points * 2` cells; keep cells whose min distance to any route vertex (routes thinned to ~every 2 km first) ≤ `max_distance_km`; if still > `max_points`, increase spacing by 1.25× and repeat.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add geometry helpers`.

### Task 3: Risk rules

**Files:** Create `backend/routing/services/risk.py`, `backend/routing/tests/test_risk.py`

**Interfaces — Produces:**
- `class RiskLevel(IntEnum)`: `LOW=0, MODERATE=1, HIGH=2, SEVERE=3, NO_TRAVEL=4`; property `label -> str` (`"low" … "no_travel"`)
- `@dataclass(frozen=True) Conditions`: `wind_mph: float, gust_mph: float, rain_in_hr: float, snow_in_hr: float, temp_f: float, weather_code: int`
- `classify_wind(mph: float) -> RiskLevel`, `classify_rain(in_hr: float) -> RiskLevel`, `classify_snow(in_hr: float) -> RiskLevel`
- `@dataclass(frozen=True) RiskAssessment`: `level: RiskLevel, drivers: list[str]` (human-readable, e.g. `"Wind 38 mph (High)"`, `"Load rule: 38 mph wind with 45,000 lb → Severe"`)
- `assess(conditions: Conditions, load_lb: float) -> RiskAssessment`
- `risk_intensity(conditions: Conditions, load_lb: float) -> float` — continuous 0–4: per condition, linear position inside its band (e.g. wind 30 → 1.5), max across conditions, then floor at the load-rule level; capped at 4.

- [ ] **Step 1: failing tests** (parametrized, every edge):
  - wind: 24.9→LOW, 25→MODERATE, 34.9→MODERATE, 35→HIGH, 45→SEVERE, 54.9→SEVERE, 55→NO_TRAVEL
  - rain: 0.09→LOW, 0.10→MODERATE, 0.25→HIGH, 0.50→SEVERE, 1.00→SEVERE, 1.01→NO_TRAVEL
  - snow: 0.4→LOW, 0.5→MODERATE, 1.0→HIGH, 2.0→SEVERE, 3.0→SEVERE, 3.1→NO_TRAVEL
  - load: wind 50 + 30,000 lb → SEVERE; wind 50 + 30,001 → NO_TRAVEL; wind 40 + 40,000 → HIGH; wind 40 + 40,001 → SEVERE; wind 60 + 1,000 → NO_TRAVEL
  - max rule: wind 10, rain 0.3, snow 0 → HIGH; drivers contains a string starting `"Rain"`
  - calm: all zero → LOW, `drivers == []`
  - `risk_intensity` all zero == 0; wind 30 == 1.5 ± 0.01; wind 40 + 45,000 lb ≥ 3.0
- [ ] **Step 2:** Run `pytest routing/tests/test_risk.py` → FAIL.
- [ ] **Step 3:** Implement with band tables as module constants (one place to read the rules).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add weather risk rules with load adjustments`.

### Task 4: Summaries and recommendation

**Files:** Create `backend/routing/services/recommend.py`, `backend/routing/tests/test_recommend.py`

**Interfaces:**
- Consumes: `RiskLevel` (Task 3), `stretch_miles` (Task 2)
- Produces:
  - `@dataclass RouteSummary`: `route_id: str, distance_miles: float, duration_s: int, miles_by_level: dict[str, float]` (all five labels present), `avg_risk: float, worst_level: RiskLevel`; method `to_dict() -> dict` (worst_level as int)
  - `summarize(route_id: str, levels: list[RiskLevel], positions: list[float], distance_miles: float, duration_s: int) -> RouteSummary`
  - `rank_key(s: RouteSummary) -> tuple`
  - `@dataclass Recommendation`: `route_id: str, ranking: list[str], reason: str, safe: bool`; `to_dict()`
  - `recommend(summaries: list[RouteSummary], labels: dict[str, str]) -> Recommendation` (labels map id → "Route A")

- [ ] **Step 1: failing tests:**
  - `summarize` with levels `[LOW, HIGH, LOW, LOW]`, positions `[0,25,50,60]` → `miles_by_level["high"] == 25`, `["low"] == 35`, `avg_risk == round(2*25/60, 2)`
  - ranking each tie-break in isolation: fewer no_travel beats fewer severe; fewer severe wins; tie on severe → fewer high wins; tie → lower avg_risk wins; full tie → shorter duration wins
  - rounding: severe 10.04 vs 10.01 counts as tie → falls through to next criterion
  - `safe is False` when every route has `no_travel > 0`; True otherwise
  - `reason` mentions the winning label and the deciding metric (e.g. contains `"severe"` when decided by severe miles; contains `"faster"` or `"shorter"` when decided by duration)
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Reason: compare winner with runner-up on the first differing key element and phrase that difference; append time delta vs the fastest route if winner is not fastest.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add route summaries and recommendation ranking`.

### Task 5: Google Routes client with 3-route guarantee

**Files:** Create `backend/routing/services/errors.py`, `backend/routing/services/google_routes.py`, `backend/routing/tests/test_google_routes.py`; Modify settings (`GOOGLE_MAPS_API_KEY` replaces `TOMTOM_API_KEY`), `.env.example`

**Interfaces:**
- Consumes: `decode_polyline`, `LatLng` (Task 2)
- Produces:
  - `errors.py`: `class UpstreamError(Exception)`, `class NoRouteFound(Exception)`
  - `@dataclass Step`: `distance_m: float, duration_s: float`
  - `@dataclass Route`: `id: str, label: str, description: str, encoded_polyline: str, points: list[LatLng], distance_m: float, duration_s: float, steps: list[Step]` (step durations scaled so they sum to `duration_s`)
  - `class RoutesClient(api_key: str, session: requests.Session | None = None, timeout: float = 15)` with `compute(origin: LatLng, destination: LatLng, departure: datetime, *, alternatives: bool = True, modifiers: dict | None = None) -> list[Route]`
  - `are_similar(a: list[LatLng], b: list[LatLng], within_km: float = 1.0, ratio: float = 0.85) -> bool`
  - `get_three_routes(client: RoutesClient, origin, destination, departure) -> list[Route]` — ids `"A","B","C"`, labels `"Route A"…`, ordered by duration

Request: `POST https://routes.googleapis.com/directions/v2:computeRoutes`, headers `X-Goog-Api-Key`, `X-Goog-FieldMask: routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.description,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration`. Body: `travelMode: DRIVE`, `routingPreference: TRAFFIC_AWARE`, `units: IMPERIAL`, `computeAlternativeRoutes`, `routeModifiers`, `departureTime` (RFC 3339, only when ≥ now + 1 min). Durations parse `"1234s"`.

- [ ] **Step 1: failing tests** (fake session returning canned JSON; no network):
  - parses 2 routes from a fixture into `Route` objects with correct miles/seconds and step durations summing to `duration_s` (± 1)
  - departure in the past → request body has no `departureTime`; future → present
  - HTTP 403 → raises `UpstreamError` with message mentioning the API key; `{}` response → `NoRouteFound`
  - `get_three_routes`: default call returns 1 route; `avoidHighways` returns a distinct route; `avoidTolls` returns a near-duplicate of the first (dropped); `avoidFerries` returns a third distinct route → exactly 3 routes, ids A/B/C, sorted by duration
  - `get_three_routes` when every variant duplicates the default → 1 route returned (no error)
  - `are_similar` true for identical point lists, false for parallel routes 20 km apart
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Top-up order: `{}` with alternatives, then `{"avoidHighways": True}`, `{"avoidTolls": True}`, `{"avoidFerries": True}` (each without alternatives), stopping at 3. Top-up calls run in a `ThreadPoolExecutor`. If only 1–2 distinct exist, return what exists (UI shows a note).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add Google Routes client with alternative top-up`.

### Task 6: Open-Meteo client

**Files:** Create `backend/routing/services/weather.py`, `backend/routing/tests/test_weather.py`

**Interfaces:**
- Consumes: `Conditions` (Task 3), `UpstreamError` (Task 5)
- Produces:
  - `@dataclass HourlySeries`: `times: list[datetime]` (UTC, hourly), `wind_mph, gust_mph, rain_in, snow_in, temp_f: list[float]`, `weather_code: list[int]`
  - `class WeatherClient(session=None, timeout: float = 15, batch_size: int = 100)` with `hourly(points: list[LatLng], start: datetime, end: datetime) -> list[HourlySeries]` (same order/length as `points`)
  - `conditions_at(series: HourlySeries, t: datetime) -> Conditions`

Request: `GET https://api.open-meteo.com/v1/forecast` with comma-joined `latitude`/`longitude`, `hourly=temperature_2m,rain,showers,snowfall,wind_speed_10m,wind_gusts_10m,weather_code`, `wind_speed_unit=mph`, `precipitation_unit=inch`, `temperature_unit=fahrenheit`, `timezone=GMT`, `start_hour`/`end_hour` (`YYYY-MM-DDTHH:00`). `rain_in = rain + showers`. If `hourly_units.snowfall == "cm"`, divide by 2.54. Points rounded to 0.05° and de-duplicated before requesting; cached per (rounded point, start, end) in Django cache.

- [ ] **Step 1: failing tests** (fake session):
  - 3 points of which 2 round to the same cell → one upstream request with 2 coordinates, 3 series returned in input order
  - 150 unique points with `batch_size=100` → 2 requests
  - snowfall unit `cm` value 2.54 → `snow_in == 1.0`
  - `conditions_at` at 10:30 with wind 20 @10:00 and 30 @11:00 → wind 25; rain uses the 11:00 value (hour bucket ending at ceil)
  - `conditions_at` exactly on the hour 10:00 uses 10:00 values
  - upstream 500 → `UpstreamError`; second identical call served from cache (no request)
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; batches fetched in parallel (thread pool, max 4).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add batched Open-Meteo weather client`.

### Task 7: Trip planner

**Files:** Create `backend/routing/services/planner.py`, `backend/routing/services/clients.py`, `backend/routing/tests/test_planner.py`

**Interfaces:**
- Consumes: Tasks 2–6
- Produces:
  - `clients.py`: `get_routes_client() -> RoutesClient` (from `settings.GOOGLE_MAPS_API_KEY`; raises `UpstreamError("Routing is not configured")` if empty), `get_weather_client() -> WeatherClient` — the seam tests monkeypatch
  - `INTERVALS = (10, 25, 50)`
  - `eta_at_mile(route: Route, mile: float, departure: datetime) -> datetime`
  - `plan_trip(origin: LatLng, destination: LatLng, departure: datetime, load_lb: float, routes_client, weather_client) -> dict` returning:

```json
{
  "generated_at": "iso",
  "routes": [{"id": "A", "label": "Route A", "description": "I-35 N",
              "polyline": "<encoded>", "distance_miles": 0.0, "duration_s": 0}],
  "intervals": {
    "25": {
      "checkpoints": {"A": [{"mile": 0.0, "lat": 0.0, "lng": 0.0, "eta": "iso",
        "level": 0, "level_label": "low", "drivers": [], "stretch_miles": 0.0,
        "wind_mph": 0.0, "gust_mph": 0.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0,
        "temp_f": 0.0, "weather_code": 0}]},
      "summaries": {"A": {"route_id": "A", "distance_miles": 0.0, "duration_s": 0,
        "miles_by_level": {"low": 0.0, "moderate": 0.0, "high": 0.0, "severe": 0.0, "no_travel": 0.0},
        "avg_risk": 0.0, "worst_level": 0}},
      "recommendation": {"route_id": "A", "ranking": ["A"], "reason": "…", "safe": true}
    }
  }
}
```
(keys `"10"`, `"25"`, `"50"` all present; numbers rounded: miles 0.1, weather 0.01)

- [ ] **Step 1: failing tests** (fake clients: routes client returns 2 straight-line routes of 60 and 70 miles; weather client returns calm series except a configurable windy cell):
  - result has 3 interval keys; route A at interval 25 has checkpoint miles `[0, 25, 50, 60]` and stretch miles summing to 60.0
  - `eta_at_mile`: a route with steps (10 mi, 600 s), (10 mi, 1200 s) → mile 15 ETA = departure + 1200 s
  - windy cell (wind 50) on route A only, load 35,000 → A has `no_travel` miles > 0, recommendation is B, `safe` True
  - 7-mile route → checkpoints `[0, 7]` for every interval (Review Focus 2)
  - weather client called once per plan (union of positions), with window start = departure hour, end ≥ departure + longest duration
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add trip planner orchestration`.

### Task 8: Trips API

**Files:** Create `backend/routing/serializers.py`, `backend/routing/tests/test_api.py`; Modify `backend/routing/views.py`, `backend/routing/urls.py`

**Interfaces:**
- Consumes: `TripPlan` (Task 1), `plan_trip`, `get_routes_client`, `get_weather_client` (Task 7), errors (Task 5)
- Produces endpoints (spec §4): `POST /api/trips/` → 201 `{"id", "created_at", "origin", "destination", "departure_time", "load_weight_lb", "result"}`; `GET /api/trips/` → list of the same without `result` (10 newest); `GET /api/trips/<uuid>/` → full; 404 for unknown id.
- `TripRequestSerializer`: `origin`/`destination` = nested `{label: str ≤ 200, lat: float −90..90, lng: float −180..180}`, `departure_time` (aware datetime required), `load_weight_lb` int 1..150000.

- [ ] **Step 1: failing tests** (`django_db`, monkeypatch clients with Task 7 fakes):
  - valid POST → 201, row saved, `result.intervals["25"]` exists; GET by id returns same
  - departure 2 h ago → 400; 8 days ahead → 400; naive `"2026-12-13T08:00:00"` → 400; `"…T08:00:00-06:00"` accepted and returned in UTC (Review Focus 3)
  - weight 0 and 150001 → 400; identical origin/destination → 400
  - routes client raising `UpstreamError` → 502 `{"detail": …}`; `NoRouteFound` → 422 `{"detail": "No drivable route found between these locations."}` (Review Focus 4, 5)
  - GET list returns ≤ 10 newest, without `result`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (DRF generic views; map exceptions in the create view).
- [ ] **Step 4:** Run full suite → PASS.
- [ ] **Step 5:** Commit `feat(api): add trips endpoints`.

### Task 9: Corridor heatmap

**Files:** Create `backend/routing/services/heatmap.py`, `backend/routing/tests/test_heatmap.py`; Modify views/urls (`GET /api/trips/<uuid>/heatmap/`), `test_api.py`

**Interfaces:**
- Consumes: `corridor_grid`, `decode_polyline`, `WeatherClient`, `risk_intensity`
- Produces: `build_heatmap(polylines: list[str], departure: datetime, load_lb: float, weather_client) -> dict` = `{"points": [[lat, lng]], "times": [iso × 49], "values": [[float × len(points)] × 49]}` (values 0–4, 2 decimals). Endpoint computes once, stores in `TripPlan.heatmap`, returns stored copy afterwards.

- [ ] **Step 1: failing tests:** 49 times, first = departure floored to the hour; `len(values) == 49` and each row `len == len(points) <= 400`; windy fake cell yields value ≥ 3 in that column; endpoint second call does not call weather client again; 7-mile trip still returns ≥ 1 point.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(api): add 0-48h corridor heatmap endpoint`.

### Task 10: Live smoke check (needs real key)

- [ ] **Step 1:** With `GOOGLE_MAPS_API_KEY` in `backend/.env`, run server and POST Dallas, TX (32.7767, −96.7970) → Denver, CO (39.7392, −104.9903), departure tomorrow 08:00 local, 42,000 lb. Expected: 201, 3 routes (or 2 with log line explaining), checkpoints at all intervals, heatmap 49 frames, total time < 10 s.
- [ ] **Step 2:** Fix any field-mask/unit surprises with a test reproducing them first; commit `fix(api): …` as needed.

## Frontend

### Task 11: Frontend foundation

**Files:** Create `frontend/src/types.ts`, `frontend/src/api/client.ts`, `frontend/src/lib/{format,risk,polyline}.ts` + `*.test.ts`, `frontend/src/App.tsx` (router), `frontend/.env.example`, `frontend/vitest.config.ts`; Modify `vite.config.ts` (Tailwind plugin), `src/index.css`, `src/main.tsx`; remove template assets.

**Interfaces — Produces:**
- `types.ts`: TS mirrors of Task 7/8/9 JSON — `Place`, `TripRequest`, `RouteInfo`, `Checkpoint`, `RouteSummary`, `Recommendation`, `IntervalResult`, `PlanResult`, `Trip`, `TripListItem`, `Heatmap`, `Interval = 10 | 25 | 50`, `RiskLevel = 0|1|2|3|4`
- `api/client.ts`: `planTrip(req: TripRequest): Promise<Trip>`, `getTrip(id: string): Promise<Trip>`, `listTrips(): Promise<TripListItem[]>`, `getHeatmap(id: string): Promise<Heatmap>`; base `import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000"`; non-2xx throws `ApiError(status, detail)`
- `lib/risk.ts`: `RISK_META: Record<RiskLevel, {label: string; color: string; rgb: [number, number, number]}>` (Low green, Moderate yellow, High orange, Severe red, No Travel dark purple — colour-blind-checked), `intensityColorRange` for heatmap
- `lib/format.ts`: `formatDuration(s) → "11 h 05 min"`, `formatMiles(m) → "663 mi"`, `formatDateTime(iso) → local "Thu 14:00"`, `toLocalInputValue(date)`, `fromLocalInputValue(str) → ISO with offset`
- `lib/polyline.ts`: `decodePolyline(encoded): [number, number][]` returning `[lng, lat]` (deck.gl order)
- Routes: `/` and `/trips/:id` → `PlannerPage`

- [ ] **Step 1:** `npm i @tanstack/react-query react-router-dom @vis.gl/react-google-maps @deck.gl/core @deck.gl/layers @deck.gl/aggregation-layers @deck.gl/google-maps` and `npm i -D tailwindcss @tailwindcss/vite vitest`.
- [ ] **Step 2: failing tests:** `formatDuration(39900) === "11 h 05 min"`; `formatMiles(662.96) === "663 mi"`; `decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")[0]` equals `[-120.2, 38.5]`; `fromLocalInputValue` output matches `/[+-]\d\d:\d\d$|Z$/`; every RiskLevel has meta.
- [ ] **Step 3:** `npx vitest run` → FAIL. Implement. `npx vitest run` → PASS; `npm run build` → PASS.
- [ ] **Step 4:** Commit `feat(web): add frontend foundation, API client and helpers`.

### Task 12: Trip form with Places autocomplete

**Files:** Create `frontend/src/components/TripForm.tsx`, `PlaceInput.tsx`, `frontend/src/pages/PlannerPage.tsx` (layout shell: side panel + map area)

**Interfaces:** `TripForm({onSubmit: (req: TripRequest) => void, loading: boolean, initial?: Partial<TripRequest>})`; `PlaceInput({label, value: Place | null, onChange})` using `useMapsLibrary("places")` → `AutocompleteSuggestion.fetchAutocompleteSuggestions` (debounced 250 ms, session token) and `place.fetchFields({fields: ["location","formattedAddress"]})`.

- [ ] **Step 1:** Implement; client-side validation mirrors Global Constraints (inline messages); default departure = next full hour; load default 40,000 lb; keyboard navigation in suggestions.
- [ ] **Step 2:** Verify in browser: picking Dallas and Denver fills both; submit disabled until valid. `npm run build` passes.
- [ ] **Step 3:** Commit `feat(web): add trip form with Places autocomplete`.

### Task 13: Results panel

**Files:** Create `components/ResultsPanel.tsx`, `RouteCard.tsx`, `RiskStrip.tsx`, `IntervalToggle.tsx`, `RecommendationBanner.tsx`

**Interfaces:** `ResultsPanel({trip: Trip, interval, onIntervalChange, selectedRouteId, onSelectRoute, onHoverRoute})`. `RiskStrip({checkpoints: Checkpoint[], totalMiles})` — flex segments widths ∝ `stretch_miles`, colour by level, title tooltip.

- [ ] **Step 1:** Implement: banner (recommended label, reason; red "No safe route at this departure time" when `safe === false`; note when < 3 routes), interval toggle, cards sorted by recommendation ranking with distance, duration, miles per level, avg risk, risk strip, "Recommended" badge.
- [ ] **Step 2:** Verify with a saved real trip: switching interval updates instantly with no network request (Network tab). Build passes.
- [ ] **Step 3:** Commit `feat(web): add route results panel`.

### Task 14: Map with routes and checkpoints

**Files:** Create `components/MapView.tsx`, `components/DeckOverlay.tsx`, `components/CheckpointTooltip.tsx`, `components/Legend.tsx`

**Interfaces:** `MapView({trip, interval, selectedRouteId, hoveredRouteId, heatmap?: Heatmap, hour: number, showHeatmap: boolean, onSelectRoute})`. `DeckOverlay({layers})` attaches a `GoogleMapsOverlay` to `useMap()` once and calls `setProps({layers})` on change.

- [ ] **Step 1:** Implement layers (all memoised on their data): non-selected routes `PathLayer` grey width 4 pickable (click selects); selected route `PathLayer` of per-stretch segments coloured by level width 7; `ScatterplotLayer` checkpoints (radius 6 px, white outline) with hover tooltip (mile, ETA local, wind/gust, rain, snow, temp, level, drivers); origin/destination `AdvancedMarker`s; fit bounds on new trip. Map style muted (Map ID or styles) so risk colours stand out.
- [ ] **Step 2:** Verify: 3 routes visible, hover shows tooltip, clicking a route syncs with cards. Build passes.
- [ ] **Step 3:** Commit `feat(web): render routes and checkpoints on Google map`.

### Task 15: Heatmap and forecast slider

**Files:** Create `components/ForecastSlider.tsx`, `hooks/useHeatmap.ts`; Modify `MapView.tsx`, `PlannerPage.tsx`

**Interfaces:** `useHeatmap(tripId?: string)` → TanStack Query on `getHeatmap`, `staleTime: Infinity`. `ForecastSlider({times: string[], hour, onChange, playing, onTogglePlay, showHeatmap, onToggleHeatmap})`.

- [ ] **Step 1:** HeatmapLayer data = `points` indices; `getPosition: i => points[i]`, `getWeight: i => values[hour][i]`, `updateTriggers: {getWeight: hour}`, `radiusPixels` ~40, `colorRange` from `intensityColorRange`, `aggregation: "MEAN"`, `weightsTextureSize` default. Slider: 0–48 step 1, label `+12 h · Thu 20:00`, play advances 1 h every 400 ms and loops; arrow keys work. Loading shimmer while heatmap request is pending.
- [ ] **Step 2:** Verify: dragging slider and play are smooth (Performance panel, no long tasks > 50 ms during drag), no network calls while sliding. Build passes.
- [ ] **Step 3:** Commit `feat(web): add corridor heatmap with 0-48h forecast slider`.

### Task 16: Saved trips, states, responsive polish

**Files:** Create `components/RecentTrips.tsx`, `components/EmptyState.tsx`, `components/ErrorState.tsx`; Modify `PlannerPage.tsx`

- [ ] **Step 1:** After `planTrip` success navigate to `/trips/:id`; `/trips/:id` loads via `getTrip` and pre-fills form; recent trips list (click opens); loading skeleton with progress text ("Finding routes… Checking weather at checkpoints…"); error state shows API `detail` with retry; < 900 px layout: panel becomes bottom sheet.
- [ ] **Step 2:** Verify: refresh on `/trips/:id` restores everything; bad input path shows API message; mobile width usable. Build + vitest pass.
- [ ] **Step 3:** Commit `feat(web): add saved trips, loading/error states and responsive layout`.

## Ship

### Task 17: Deployment and documentation

**Files:** Create `render.yaml`, `backend/build.sh`, `frontend/vercel.json`, `docs/architecture.md` (optional diagram); Modify `README.md`

- [ ] **Step 1:** `render.yaml`: Postgres (free) + web service (`rootDir: backend`, build `./build.sh` = pip install, collectstatic, migrate; start `gunicorn config.wsgi --workers 2 --threads 4 --timeout 60`), env vars from spec §2. `vercel.json` SPA rewrite to `/index.html`.
- [ ] **Step 2:** Deploy; set `CORS_ALLOWED_ORIGINS`, `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, keys; restrict browser key to the Vercel domain. Verify Dallas → Denver works on the hosted URL.
- [ ] **Step 3:** README: live link, screenshots/GIF, setup, architecture, risk rules table with our edge calls, recommendation logic, API reference, testing, known limitations (spec §7), Loom link placeholder.
- [ ] **Step 4:** Commit `docs: add deployment config and full README`.

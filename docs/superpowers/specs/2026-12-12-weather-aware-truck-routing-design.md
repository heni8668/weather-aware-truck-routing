# Weather-Aware Truck Routing — Design

Date: 2026-12-12 · Status: approved

## 1. Intent

Hiring assessment for Spotter AI (Full Stack Developer). Build a React + Django web
app that helps a truck driver choose the safest route based on weather, load weight
and travel time. Deliverables: GitHub repo, hosted app, 5–10 min Loom walkthrough.
Time box: 4 days / 16 hours.

Grading (from the brief): 40% routes/weather/risk/recommendation logic · 40% UI, map
and heatmap smoothness and performance · 15% code quality · 5% docs and walkthrough.
"Prioritize correctness and clarity over extra features."

**Goals**
- User enters origin, destination, departure date/time, load weight.
- 3 route options from a routing API.
- Weather sampled every 10 / 25 / 50 miles at the truck's estimated arrival time at
  each checkpoint.
- Risk per checkpoint using the brief's thresholds and load rules (exactly).
- Recommend the best route: fewest Severe miles → fewest High miles → lowest average
  risk → shortest travel time.
- Map shows all routes, checkpoints, risk levels, ETAs, route summaries.
- Weather heatmap along the trip corridor with a 0–48 h forecast slider.

**Non-goals**: user accounts, building a routing engine, HOS/ELD logic, turn-by-turn
navigation, native mobile.

**Anti-goals** (failure even if it "works"): risk numbers that disagree with the
brief's tables; a slider that stutters; fewer than 3 routes on ordinary long trips;
API keys committed to git; a hosted demo that breaks during review.

## 2. Decisions

| Area | Choice | Why |
|---|---|---|
| Routing | Google **Routes API** `computeRoutes`, `computeAlternativeRoutes: true`, called from the backend | User's choice (has Google key). Returns up to 3 routes. |
| 3-route guarantee | If Google returns < 3, issue extra requests with route modifiers (`avoidHighways`, `avoidTolls`, `avoidFerries`) and keep only routes that are meaningfully different | Google sometimes returns only the default route. |
| Truck mode | Not used (DRIVE mode) | Google's large-vehicle routing returns a single route and may need access approval. Load weight drives the brief's risk rules. Documented as a known limitation. |
| Place input | Google **Places API (New)** autocomplete in the browser | Best-in-class address search; returns coordinates. |
| Map | Google **Maps JavaScript API** via `@vis.gl/react-google-maps` | User's choice; official React bindings. |
| Map overlays | **deck.gl** via `GoogleMapsOverlay` (PathLayer, ScatterplotLayer, HeatmapLayer) | Google's own HeatmapLayer was removed May 2026; Google recommends deck.gl. GPU rendering keeps the slider smooth. |
| Weather | **Open-Meteo** forecast API (no key), hourly, many coordinates per request | Free, hourly to 16 days, batched multi-location requests. |
| Database | **PostgreSQL** (user's choice) via `DATABASE_URL`; Docker Compose locally | Persists every plan → shareable `/trips/<id>` link + recent trips. |
| Cache | Django in-memory cache for upstream responses | Speed and free-tier limits. |
| Frontend stack | React 19 + TypeScript + Vite, TanStack Query, React Router, Tailwind CSS v4 | Fast, typed, polished UI with little custom CSS. |
| Tests | pytest + pytest-django (backend), Vitest (frontend utilities) | Risk/recommendation logic is the most graded part; it must be proven. |
| Hosting | API + Postgres on Render (or Neon for Postgres), frontend on Vercel | Free tiers, simple env-var config. |

**Keys**: server key `GOOGLE_MAPS_API_KEY` (backend `.env`, Routes API). Browser key
`VITE_GOOGLE_MAPS_API_KEY` (frontend `.env.local`, Maps JS + Places), HTTP-referrer
restricted. Neither is ever committed.

## 3. Domain rules (the graded core)

### 3.1 Condition thresholds

Values are classified in half-open bands so every value maps to exactly one level.
Levels are scored Low 0, Moderate 1, High 2, Severe 3, No Travel 4.

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | < 25 | 25 ≤ w < 35 | 35 ≤ w < 45 | 45 ≤ w < 55 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10 ≤ r < 0.25 | 0.25 ≤ r < 0.50 | 0.50 ≤ r ≤ 1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5 ≤ s < 1.0 | 1.0 ≤ s < 2.0 | 2.0 ≤ s ≤ 3.0 | > 3.0 |

The brief's bands overlap at shared edges (e.g. rain 0.25 is in both Moderate and
High). Our call: a shared edge belongs to the **higher** band (safety first), except
the top edges, where the brief is explicit ("> 1.00", "> 3.0" for No Travel).

Checkpoint level = max(wind level, rain level, snow level), then load rules.

### 3.2 Load rules (applied after the table, can only raise the level)
- wind ≥ 55 mph → No Travel (any load)
- 45 ≤ wind < 55 and load > 30,000 lb → No Travel
- 35 ≤ wind < 45 and load > 40,000 lb → Severe

### 3.3 Weather inputs
- Wind: Open-Meteo `wind_speed_10m` (sustained, mph). Gusts shown for information.
- Rain rate: `rain + showers` for the hour (inches, `precipitation_unit=inch`).
- Snow rate: `snowfall` for the hour (inches with the same unit setting).
- Time: Open-Meteo hourly precipitation is the total over the preceding hour, so for
  ETA *t* we use the hour bucket ending at ceil(t). Wind is linearly interpolated
  between the surrounding hours.

### 3.4 Checkpoints and ETAs
- Decode each route polyline; compute cumulative distance (haversine).
- Checkpoints at mile 0, every N miles, and the destination (N ∈ {10, 25, 50}).
- ETA = departure + time along the route at that distance, interpolated from the
  route's per-step durations (so slow city stretches and fast highway stretches are
  respected), not a flat average speed.
- All three intervals are computed in one request, so switching 10/25/50 in the UI
  is instant. Weather is fetched once for a 5-mile sample grid (5 divides 10, 25 and
  50) with coordinates rounded to 0.05° for caching and de-duplication.

### 3.5 Route summaries and recommendation
- Each checkpoint represents the stretch from the midpoint with its previous
  checkpoint to the midpoint with its next one, so the stretches add up exactly to the
  route length.
- Per route: miles at each level, mileage-weighted average risk score, distance,
  duration, worst checkpoint, and the conditions driving the risk.
- Ranking key (lowest wins):
  `(no_travel_miles, severe_miles, high_miles, avg_risk, duration)`.
  No Travel ranks above Severe: the brief lists Severe first but a route with No
  Travel stretches must never win over one without. (Our call, documented.)
- Floating values are rounded (miles 0.1, avg risk 0.01) before comparing so noise
  does not decide the winner.
- A plain-English reason is generated (e.g. "Route B: 0 severe miles vs 42 on Route
  A; 18 min longer").
- If every route has No Travel stretches, the best one is still ranked first but
  the UI shows a clear "No safe route at this departure time" warning.

### 3.6 Heatmap
- Corridor: a grid over the bounding box of all routes (buffered ~30 km), kept only
  where a grid point is within ~40 km of any route; spacing chosen so the grid is
  ≤ ~400 points.
- Hours 0–48 counted **from departure time**, hourly (49 frames).
- Each point/hour gets a continuous risk intensity (0–4) using the same thresholds
  (interpolated within bands so the heat looks smooth) and the same load rules.
- Returned in one compact payload: `points [[lat,lng]]`, `times [iso]`,
  `values[hour][point]`. The slider only changes which array the deck.gl layer reads,
  so no network call happens while sliding.

## 4. Backend design

```
backend/routing/
  models.py          TripPlan
  serializers.py     input validation + output shape
  views.py           API endpoints
  services/
    geo.py           polyline decode, haversine, sampling, corridor grid
    google_routes.py Routes API client + 3-route top-up + de-duplication
    weather.py       Open-Meteo client (batched, cached)
    risk.py          thresholds + load rules (pure functions)
    recommend.py     summaries, ranking, explanation (pure functions)
    planner.py       orchestrates routes → checkpoints → weather → risk → ranking
    heatmap.py       corridor grid + 49 hourly frames
  tests/
```

**Model** `TripPlan`: `id` (UUID), `created_at`, `origin` (label, lat, lng),
`destination` (label, lat, lng), `departure_time`, `load_weight_lb`, `result` (JSON),
`heatmap` (JSON, nullable, filled on first request).

**API**
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health/` | liveness |
| POST | `/api/trips/` | plan a trip → 201 with routes, checkpoints (all intervals), summaries, recommendation |
| GET | `/api/trips/` | 10 most recent trips (summary only) |
| GET | `/api/trips/<id>/` | stored plan |
| GET | `/api/trips/<id>/heatmap/` | corridor heatmap (computed once, then stored) |

**Validation**: origin and destination required (label + lat/lng), not identical;
departure from 1 h ago up to 7 days ahead (so departure + trip + 48 h stays within
Open-Meteo's 16-day forecast); load 1 – 150,000 lb.

**Errors**: 400 validation · 422 no route found · 502 upstream service failure, each
with a readable message the UI shows as-is. Upstream calls run in parallel (thread
pool) with timeouts.

## 5. Frontend design

```
┌──────────────────────┬───────────────────────────────────────────┐
│ Trip form            │                                           │
│  Origin  [autocomp]  │              Google map                   │
│  Dest    [autocomp]  │   routes (recommended = risk-coloured,    │
│  Depart  [datetime]  │   others muted), checkpoint dots with     │
│  Load    [lb]        │   hover tooltips, corridor heatmap        │
│  [Plan route]        │                                           │
│──────────────────────│                           ┌─ legend ─┐    │
│ Interval 10|25|50    │                           └──────────┘    │
│ ★ Recommended: B     │                                           │
│  reason…             │  ┌─ forecast slider ─────────────────┐    │
│ Route cards A B C    │  │ ▶ +0h ━━━━━●━━━━━━━━ +48h  Thu 14:00│    │
│  dist · time · risk  │  └───────────────────────────────────┘    │
│  risk strip ▮▮▮▮▮▮   │                                           │
└──────────────────────┴───────────────────────────────────────────┘
```

- Route cards: distance, duration, miles per level, average risk, a horizontal
  "risk strip" (each checkpoint stretch coloured by level). Clicking a card selects
  that route on the map; hovering highlights it.
- Map: deck.gl PathLayer for routes (selected route drawn by risk-coloured segments),
  ScatterplotLayer for checkpoints (tooltip: mile, ETA, wind/gust, rain, snow, level,
  reason), HeatmapLayer for the corridor, origin/destination markers, auto-fit bounds.
- Slider: 0–48 h, play/pause animation, label shows the real local date/time; toggle
  heatmap on/off.
- Layer data is memoised; only `getWeight` changes with the slider hour (deck.gl
  `updateTriggers`), so moving the slider redraws without rebuilding geometry.
- States: empty (intro), loading (skeleton + progress text), error (message + retry),
  "no safe route" warning.
- `/trips/:id` loads a saved plan; the URL updates after planning so it can be shared.
- Recent trips list under the form.
- Responsive: below ~900 px the panel becomes a bottom sheet over the map.
- Times shown in the user's local timezone; sent to the API as ISO 8601 with offset.

## 6. Quality

- Backend tests: risk thresholds at every boundary, load rules, ranking order for
  each tie-break, checkpoint spacing and stretch miles summing to route length, ETA
  interpolation, route de-duplication, planner with mocked upstream clients, API
  validation and error codes.
- Frontend: TypeScript strict, Vitest for formatting/colour helpers, production build
  must pass.
- README: setup, architecture, risk logic and our calls, known limitations, links.

## 7. Known limitations (to state in README and Loom)
- Car (DRIVE) routing, not truck-legal routing; load weight affects risk only.
- Open-Meteo is a model forecast at ~2–11 km resolution; checkpoint weather is the
  nearest grid value.
- ETAs ignore rest breaks and stops.

## 8. Left to the builder
Exact spacing/thresholds for corridor grid size, colour palette, copy text, the
route-similarity cut-off for de-duplication (start at > 85% of sampled points within
1 km of the other route), and component breakdown.

# Weather-Aware Truck Routing

Helps a truck driver choose the safest route based on **weather, load weight and travel time**.
Enter an origin, destination, departure time and load weight. The app finds three routes, reads the
forecast at checkpoints along each one for the hour the truck will actually be there, scores the risk
using the brief's thresholds and load rules, and recommends a route. Routes, checkpoints, ETAs and a
0–48 hour corridor weather heatmap are shown on a Google map.

**Live app:** https://weather-aware-truck-routing-pink.vercel.app · **Walkthrough (Loom):** https://www.loom.com/share/5433a99395ef49a79fbc4a20edd9c156

> The API runs on Render's free tier and sleeps after 15 minutes idle: the first request can take
> 30–60 s while it wakes up.

![Planner showing three routes from Salt Lake City to Cheyenne, the route comparison table and checkpoint table](assets/screenshot.png)

| Stack | |
|---|---|
| Backend | Django 6 · Django REST Framework · PostgreSQL · pytest (140 tests) |
| Frontend | React 19 · TypeScript · Vite · Tailwind CSS · TanStack Query · deck.gl on Google Maps · Vitest (27 tests) |
| Services | Google Routes API (routing), Google Places API (address search), Open-Meteo (weather), MET Norway (backup weather) |

---

## How it works

```
 Browser (React)                          Django API                             Upstream
 ───────────────                          ──────────                             ────────
 Trip form ── POST /api/trips/ ──────▶  planner.plan_trip ──▶ google_routes ──▶ Google Routes API
                                            │                 (3 routes, top-up)
                                            ├─ geo: checkpoints every 10/25/50 mi + ETA per checkpoint
                                            ├─ weather ──────────────────────────▶ Open-Meteo (batched)
                                            ├─ risk: thresholds + load rules
                                            └─ recommend: summaries + ranking
              ◀── 201 trip (saved in Postgres, shareable /trips/<id>)
 Map + slider ── GET /api/trips/<id>/heatmap/ ─▶ heatmap: corridor grid × 49 hours ─▶ Open-Meteo
              ◀── points + 49 frames (computed once, stored)
```

1. **Routes.** Google's Routes API returns up to 3 routes, but on long trips often only 1. When it
   returns fewer than 3, the app asks again, in parallel, with route modifiers (avoid highways, tolls,
   ferries) and with two **detours** that pass through a point either side of the straight line at
   mid-trip. It keeps only routes that differ meaningfully: two routes count as duplicates when 85% of
   each lies within 1 km of the other. If fewer than 3 distinct roads exist, the UI says so.
2. **Checkpoints and ETAs.** Checkpoints sit at mile 0, every N miles and at the destination. All
   three spacings (10, 25 and 50 mi) are computed in one request, so the toggle in the UI switches
   instantly. A checkpoint's ETA is interpolated from Google's **per-step** durations, so slow city
   stretches and fast highway stretches are respected, instead of applying one average speed.
3. **Weather at the ETA.** Each checkpoint reads the Open-Meteo hourly forecast for its own ETA.
   Wind is interpolated between hours. Rain and snow use the hour ending at or after the ETA, because
   Open-Meteo reports precipitation as the total over the preceding hour. If Open-Meteo fails (for
   example its per-IP daily quota is used up on shared hosting), the same request is answered by
   **MET Norway** instead; see [Backup weather source](#backup-weather-source).
4. **Risk.** Each checkpoint's risk is the worst of its wind, rain and snow levels, then raised by the
   load rules (see below).
5. **Recommendation.** Each checkpoint represents the road from the midpoint with its previous
   checkpoint to the midpoint with its next one, so the stretches add up exactly to the route length.
   Miles per level and a mileage-weighted average risk feed the ranking.
6. **Heatmap.** The corridor around all routes is a grid of up to 150 points, scored for every hour
   from departure to +48 h. All 49 frames come in **one** response, so moving the slider only swaps
   the weights a GPU heatmap layer reads and never waits on the network.

## Using the app

The interface is laid out as an operations console: trip input on the left, the map in the centre,
results on the right.

- **Trip form.** Origin and destination use Google address search; departure is limited to the
  next 7 days; load is 1–150,000 lb. A sample-trip menu fills in tested routes (Salt Lake City →
  Cheyenne crosses I-80 in Wyoming, which is known for wind closures).
- **Recommendation.** The recommended route and the deciding factor, in plain English. If every route
  crosses No Travel weather, a red warning appears and the pick is labelled "Least exposure", never
  "Recommended".
- **Route comparison table.** Distance, drive time, miles at No Travel / Severe / High risk, average
  risk, worst level, and a risk bar along each route. Click a row to select that route.
- **Checkpoint table.** For the selected route: mile, ETA, wind and gust, rain, snow, temperature
  and risk at every checkpoint, with what drives any elevated risk. Hovering a row rings that
  checkpoint on the map.
- **Checkpoint spacing.** Switch between 10, 25 and 50 mi; results update instantly.
- **Map.** The selected route is coloured by risk and the others are grey; hover a checkpoint for its
  details.
- **Forecast timeline.** Drag or play 0–48 h to see corridor risk change hour by hour; toggle the
  heatmap.
- **Saved trips.** Every plan gets a shareable link (`/trips/<id>`) and appears under Recent trips.
- **API status.** The top bar shows whether the backend is reachable.
- **Responsive.** Three columns from 1200 px. On phones and tablets the page stacks, leading with the
  map and results once a trip is open.

## Risk rules

Thresholds from the brief. Levels are scored Low 0 · Moderate 1 · High 2 · Severe 3 · No Travel 4.

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | < 25 | 25 – < 35 | 35 – < 45 | 45 – < 55 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10 – < 0.25 | 0.25 – < 0.50 | 0.50 – 1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5 – < 1.0 | 1.0 – < 2.0 | 2.0 – 3.0 | > 3.0 |

**Load rules** (they can only raise a level):
- wind ≥ 55 mph → No Travel for any load
- 45–54 mph and load > 30,000 lb → No Travel
- 35–44 mph and load > 40,000 lb → Severe

**Ranking** (lowest wins): No Travel miles → Severe miles → High miles → average risk → drive time.
Values are rounded (miles to 0.1, risk to 0.01) before comparing, so floating-point noise never
decides the winner. The UI explains the deciding factor in plain English, e.g.
_"Route B has the fewest severe-risk miles (0 mi vs 42 mi on Route A); 18 min longer than the fastest route."_

### Interpretation decisions

The brief leaves a few points open. These are my decisions:

| Question | Decision | Why |
|---|---|---|
| Band edges overlap (rain 0.25 appears in both Moderate and High) | A shared edge belongs to the **higher** band; top edges follow the brief's "> 1.00" / "> 3.0" | Safety first, and every value maps to exactly one level |
| No Travel isn't in the ranking list | No Travel miles rank **before** Severe miles | A route with No Travel stretches must never win over one without |
| Wind: sustained or gusts? | Sustained wind (`wind_speed_10m`); gusts are shown in tooltips | The thresholds read as sustained-wind limits |
| "Every 10 / 25 / 50 miles" | A user-selectable spacing; all three are computed | Instant switching, and the recommendation is shown per spacing |
| Heatmap hours | Counted from the **departure** hour | The driver cares about conditions from when they leave |
| Every route has No Travel stretches | The least bad route is still ranked first, labelled "Least exposure" under a red "No safe route" warning | The driver still needs a comparison; the timeline shows when it improves |

## Backup weather source

Open-Meteo is the primary source. When it fails, the backend retries the same request against the
[MET Norway Locationforecast API](https://api.met.no/weatherapi/locationforecast/2.0/documentation):
free, global and keyless, with limits per application (identified by the `User-Agent`) rather than per
IP address. Its data is converted to the same hourly series, so the risk rules and ranking are
unchanged. Differences:

| | Open-Meteo | MET Norway (backup) |
|---|---|---|
| Time steps | Hourly | Hourly for ~2.5 days, then 6-hourly (6 h precipitation spread evenly) |
| Snowfall | Reported directly | Estimated: precipitation at or below 32 °F counts as snow at 10:1 |
| Gusts | Reported | Not available for the US; sustained wind is shown instead (risk uses sustained wind either way) |
| Requests | Many locations per request | One per location, so a coarser grid (≤ 150 cells) |

Set `MET_NORWAY_USER_AGENT` (e.g. `my-app/1.0 https://my-site.example`) to identify your deployment,
as MET Norway's terms ask.

## Running locally

Prerequisites: Python 3.12+, Node 20+, Docker (for PostgreSQL) and Google API keys.

```bash
# 1. Database (PostgreSQL 17 on port 5433)
docker compose up -d db

# 2. API
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1        # Windows PowerShell  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env              # set DJANGO_DEBUG=true and GOOGLE_MAPS_API_KEY
python manage.py migrate
python manage.py runserver 8000   # http://localhost:8000/api/health/ (the frontend expects port 8000)

# 3. Web app
cd ../frontend
npm install
cp .env.example .env.local        # set VITE_GOOGLE_MAPS_API_KEY
npm run dev                       # http://localhost:5173
```

### Google Cloud setup

Enable the **Routes API**, **Maps JavaScript API** and **Places API (New)**, then create two keys:

| Key | Used by | APIs | Restriction |
|---|---|---|---|
| `GOOGLE_MAPS_API_KEY` | backend `.env` | Routes API | API restriction (server-side only) |
| `VITE_GOOGLE_MAPS_API_KEY` | frontend `.env.local` | Maps JavaScript, Places (New) | HTTP referrers: `localhost`, your hosted domain |

`VITE_GOOGLE_MAP_ID` is optional. Setting it switches to a vector map (smoother zoom, cloud styling).

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health/` | Liveness check |
| POST | `/api/trips/` | Plan and save a trip → `201` with routes, checkpoints, summaries and a recommendation for 10/25/50 mi |
| GET | `/api/trips/` | 10 most recent trips (no results payload) |
| GET | `/api/trips/<id>/` | A saved trip |
| GET | `/api/trips/<id>/heatmap/` | 49 hourly heatmap frames (computed on first request, then stored) |

```json
POST /api/trips/
{
  "origin":      { "label": "Dallas, TX", "lat": 32.7767, "lng": -96.797 },
  "destination": { "label": "Denver, CO", "lat": 39.7392, "lng": -104.9903 },
  "departure_time": "2026-12-13T08:00:00-06:00",
  "load_weight_lb": 42000
}
```

Errors return `{"detail": "<readable message>"}`:
- `400`: validation (departure must be within 1 h ago to 7 days ahead and include a timezone offset; load must be 1–150,000 lb)
- `422`: no drivable route
- `502`: the routing or weather service failed

## Tests

```bash
cd backend && pytest          # 140 tests: every band edge, load rule, ranking tie-break,
                              # ETA interpolation, route top-up and de-duplication, weather
                              # retries and backup source, API errors, heatmap
cd frontend && npm test       # 27 tests: formatting, polyline decoding, risk colours,
                              # route splitting, route table helpers
```

All upstream services are faked in tests, so the suite runs offline.

## Project structure

```
backend/
  config/                 settings (env-driven), urls
  routing/
    models.py             TripPlan (inputs, result JSON, heatmap JSON)
    serializers.py        request validation
    views.py              API endpoints, upstream error mapping
    services/
      geo.py              polyline decoding, distances, checkpoints, corridor grid
      risk.py             thresholds + load rules (pure functions)
      recommend.py        route summaries, ranking, explanation
      google_routes.py    Routes API client, 3-route top-up (modifiers + detours), de-duplication
      weather.py          Open-Meteo client (batched, cached, one retry on 429 or network error)
      met_norway.py       MET Norway backup weather client
      weather_fallback.py primary → backup weather switch
      planner.py          orchestration: routes → checkpoints → weather → risk → ranking
      heatmap.py          corridor grid × 49 hourly frames
    tests/
frontend/src/
  api/client.ts           typed API client
  components/             TopBar, TripForm, PlaceInput, ResultsPanel, RoutesTable,
                          CheckpointTable, MapView (deck.gl layers), ForecastSlider, …
  lib/                    risk colours, formatting, polyline, route table helpers (+ tests)
  hooks/                  heatmap and API health queries
  pages/PlannerPage.tsx   page state and responsive layout
```

## Performance notes

- **One weather request window per trip.** Checkpoint weather and the heatmap use the same 48 h
  window, so they share cache entries.
- **Fewer weather calls.** Coordinates snap to a 0.2° forecast grid (~20 km, close to the forecast
  model's 2-day resolution), so neighbouring checkpoints share data. Each still reads the hour of its
  own ETA.
- **Smooth slider.** Geometry layers are memoised. Moving the slider changes only the heatmap
  layer's weights (`updateTriggers`); no geometry is rebuilt and no request is made.
- **Saved results.** Plans and heatmaps are stored in Postgres, so reopening a trip link makes no
  calls to upstream services.

## Known limitations

- **Car routing, not truck-legal routing.** Google's truck mode returns a single route and needs
  extra access approval, so routes use DRIVE mode. Load weight affects risk scoring only.
- **Forecast resolution.** Open-Meteo is a model forecast; checkpoint weather comes from the
  surrounding ~20 km forecast cell.
- **ETAs ignore stops.** They don't include rest breaks or hours-of-service limits.
- **Weather rate limits.** Open-Meteo's free tier counts each location as one call (about 600/min,
  10,000/day). Each request is capped at 350 locations (the forecast grid coarsens for very long
  trips, e.g. coast to coast) plus 150 for the heatmap; cached repeats are free. A rate-limited or
  dropped request is retried once, then the user sees a readable error.
- **First plan can be slow.** A new trip takes a few seconds, most of it the weather download;
  repeat trips over the same corridor are served from cache.
- **No accounts.** There is no login; anyone with a trip link can open it, and the recent-trips list
  is shared by everyone using the deployment.
- **Free hosting (Render).**
  - The free API instance **spins down after 15 minutes without traffic**. The first request
    after that wakes it up and can take **about 30–60 s**; after that it responds normally. To
    avoid the wait, open `<API URL>/api/health/` a minute before using the app.
  - The free PostgreSQL database **expires 30 days after it was created**, so saved trips and the
    hosted app's history last for the review period, not indefinitely.
  - Free instances share outgoing IP addresses with other Render apps. Open-Meteo's free quota
    is counted **per IP address**, so on a busy day the shared address can hit Open-Meteo's daily
    limit. When that happens the app switches to the MET Norway backup automatically (slightly
    coarser data, see [Backup weather source](#backup-weather-source)).

## Deployment

- **API + database:** Render Blueprint (`render.yaml`). Set `GOOGLE_MAPS_API_KEY` and
  `CORS_ALLOWED_ORIGINS` (your frontend URL) in the dashboard.
- **Frontend:** Vercel with root directory `frontend`. Set `VITE_API_BASE_URL` (the Render URL) and
  `VITE_GOOGLE_MAPS_API_KEY`. `vercel.json` sends every route to the single-page app.

# Enterprise UI redesign — "Operations console"

## Why

The current UI works but reads as AI-generated: orange call-to-action, marketing copy, soft
rounded cards, pastel pills, decorative colour, loose type. This is an interview assessment
for a logistics company; the app should look like a tool a fleet operations team uses daily.
Every element on screen must be real — no invented users, metrics, or controls that do nothing.

## Goals

- Dense, aligned, scannable data: routes compared in a table, checkpoints in a table.
- One neutral visual system: slate greys, white panels, one blue accent; risk colours only
  for risk.
- Show the brief's required outputs directly: all routes, checkpoints, risk, ETAs, summaries,
  recommendation, heatmap with 0–48 h slider.

## Non-goals / anti-goals

- No backend, API, risk or ranking changes. No map rendering logic changes beyond a
  highlighted checkpoint.
- No fake chrome: no avatars, notifications, search, settings pages, invented metrics.
- No glassmorphism, gradients, emoji, illustration, or marketing copy.

## Approaches (chosen: A)

- **A. Operations console** — top bar, form left, map centre, results right with a route
  comparison table and a checkpoint table. Most real data per pixel. **Chosen by the user.**
- B. Full-bleed map with floating glass panels — flashy, common template look, fewer numbers.
- C. Multi-page dashboard with sidebar nav — more chrome, thin or fake pages.

## Layout (≥ 1024 px)

```
┌ Top bar 48px: logo mark + "Truck Routing" · Planner | ● API online ───────────────┐
├ Left 320px ──────┬ Map (flex) ─────────────────────────┬ Right 440px ────────────┤
│ TRIP             │                                     │ Trip header             │
│ Origin           │                                     │  Dallas → Denver        │
│ Destination      │                                     │  Dep · Load · Generated │
│ Departure  Load  │                                     │ Recommendation (reason) │
│ [Plan trip]      │                                     │ ROUTES table            │
│ Sample trips ▾   │                                     │ CHECKPOINTS (selected)  │
│ RECENT TRIPS     │ ── forecast timeline, docked ────── │  risk strip + table     │
└──────────────────┴─────────────────────────────────────┴─────────────────────────┘
```

Below 1024 px: one column — form, map (50 vh), results.

- **Top bar:** monochrome logo mark, product name, "New trip" link, and a status dot driven
  by the real `/api/health/` call (online / unreachable).
- **Left panel:** the trip form (labels: Origin, Destination, Departure, Load (lb); primary
  button "Plan trip"), sample trips as a quiet menu, recent trips as a compact list.
- **Map:** unchanged layers; legend as a compact key; forecast timeline docked as a full-width
  strip along the map's bottom edge (not a floating card).
- **Right panel, with a trip:**
  - Header: origin → destination, departure, load, "generated" time, interval switch
    (10 / 25 / 50 mi) as a segmented control.
  - Recommendation: neutral panel with a left accent border; route name and the backend's
    reason, verbatim. If no route is safe, the panel turns red with the no-travel message.
  - Routes table: colour swatch + id, via, distance, drive time, severe mi, high mi,
    avg risk, worst level; a thin risk distribution bar under each row; the recommended row
    is marked; clicking a row selects it, hovering highlights it on the map.
  - Checkpoints table for the selected route: mile, ETA, wind / gust, rain, snow, temp,
    risk badge, with the drivers on hover; sticky header, scrolls inside the panel. Hovering
    a row highlights that checkpoint on the map.
- **Right panel, no trip:** a plain one-line instruction and a reference table of the risk
  thresholds and load rules (real content from the brief).
- **States:** planning shows skeleton rows in the tables plus a progress line; errors show an
  inline alert with retry.

## Visual system

- Inter, base 13 px, `tabular-nums` for every number; section labels 11 px uppercase
  semibold slate-500 with tracking.
- Background slate-50; panels white; 1 px slate-200 borders; radius 6 px; shadows only on
  map overlays.
- Accent blue-600 for the primary button, selection, focus rings and the slider.
- Risk palette unchanged (Low green, Moderate yellow, High orange, Severe red, No Travel
  purple), used only for risk badges, strips, route colouring and the heatmap.
- Controls 32 px high; plain verbs in copy.

## Left to the builder

Component split, exact spacing, icon choice (inline SVG, no new icon dependency), and
table column widths.

## Verification

Vitest for any new pure logic; oxlint 0 warnings; `npm run build`; screenshots of empty,
planning, result and error states via headless Chrome at 1440×900 and 390×844.

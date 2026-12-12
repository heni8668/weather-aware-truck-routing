# Enterprise UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the frontend as a dense, neutral "operations console": top bar, form left, map centre, route comparison table and checkpoint table right.

**Architecture:** Frontend-only. Pure table/formatting logic lives in `src/lib/` with Vitest tests; components are restyled or replaced; `PlannerPage` gets a three-column grid. MapView gains one prop (`highlight`) for the hovered checkpoint row. No API changes.

**Tech Stack:** React 19, TypeScript strict, Tailwind v4, TanStack Query 5, deck.gl 9.4, Vitest, oxlint.

**Spec:** `docs/superpowers/specs/2026-12-12-enterprise-ui-redesign-design.md`

## Global Constraints

- No invented content or controls that do nothing; status shown only from `/api/health/`.
- Palette: slate neutrals, white panels, 1 px slate-200 borders, radius 6 px, accent blue-600 (`#2563eb`); risk colours (`RISK_META`) only for risk.
- Inter 13 px base, `tabular-nums` on every number, section labels 11 px uppercase semibold slate-500.
- Controls 32 px high; copy: "Plan trip", "Origin", "Destination", "Departure", "Load (lb)".
- No new runtime dependencies; icons as inline SVG.
- oxlint 0 warnings, `npm run build` passes, all Vitest tests pass.

## Review Focus

- Long place labels (airport names) must truncate, not break the table or header layout.
- A trip with fewer than 3 routes still renders the table and the "only N routes" note.
- `recommendation.safe === false` must show the red no-travel alert.
- Checkpoint table with ~80 rows (10 mi interval, 800 mi trip) must scroll inside the panel, not the page.
- Below 1024 px the layout stacks and the map keeps a usable height.

---

### Task 1: Table logic in `src/lib/routesTable.ts`

**Files:** Create `src/lib/routesTable.ts`, `src/lib/routesTable.test.ts`

**Interfaces — Produces:**
- `formatRiskMiles(miles: number): string` — `"—"` for 0; one decimal below 10; rounded otherwise (no unit).
- `interface RouteRow { route: RouteInfo; summary: RouteSummary; checkpoints: Checkpoint[]; rank: number; recommended: boolean }`
- `routeRows(trip: Trip, interval: Interval): RouteRow[]` — in `recommendation.ranking` order, rank from 1.
- `shortPlace(label: string): string` — text before the first comma.

- [ ] Step 1: tests — `formatRiskMiles(0) === "—"`, `formatRiskMiles(4.26) === "4.3"`, `formatRiskMiles(12.6) === "13"`; `routeRows` on a fixture trip with ranking `["B","A"]` and recommendation `B` returns ids `["B","A"]`, ranks `[1,2]`, recommended `[true,false]`; `shortPlace("Dallas, TX, USA") === "Dallas"`.
- [ ] Step 2: `npx vitest run src/lib/routesTable.test.ts` → FAIL (module missing).
- [ ] Step 3: implement.
- [ ] Step 4: same command → PASS.
- [ ] Step 5: commit `feat(web): route table helpers`.

### Task 2: Design tokens, app shell, three-column layout

**Files:** Modify `src/index.css`, `src/api/client.ts`, `src/pages/PlannerPage.tsx`; Create `src/components/TopBar.tsx`, `src/hooks/useApiHealth.ts`

**Interfaces — Produces:** `getHealth(): Promise<{status: string}>`; `useApiHealth(): "online" | "offline" | "checking"` (refetch every 60 s, no retry); `TopBar` (no props).

- [ ] Step 1: tokens — replace `--color-brand*` with `--color-accent: #2563eb`, `--color-accent-dark: #1d4ed8`; body `bg-slate-50 text-[13px]`; slider thumb uses accent; add `.label` utility (11 px uppercase semibold tracking slate-500) and `.num` (`tabular-nums`).
- [ ] Step 2: TopBar 48 px: monochrome mark + "Truck Routing" + "Weather risk planner" muted; right side status dot + "API online" / "API unreachable"; "New trip" link to `/`.
- [ ] Step 3: PlannerPage grid: `lg:grid-cols-[320px_1fr_440px]` under the top bar, full height; left = form + recent trips; centre = map; right = results / empty / planning / error. Below `lg`: stacked, map `h-[50vh]`.
- [ ] Step 4: `npm run build` → succeeds; commit `feat(web): console shell and layout`.

### Task 3: Left panel — form, sample trips, recent trips

**Files:** Modify `src/components/TripForm.tsx`, `src/components/PlaceInput.tsx`, `src/components/RecentTrips.tsx`

- [ ] Step 1: inputs 32 px, radius 6 px, slate-300 border, accent focus ring; labels "Origin", "Destination", "Departure", "Load (lb)"; submit "Plan trip" in accent; suggestion highlight `bg-slate-100`.
- [ ] Step 2: replace "Try:" chips with a `<select aria-label="Sample trips">` ("Sample trips…" placeholder) that fills origin/destination.
- [ ] Step 3: RecentTrips as a compact list (route on one line, departure · load muted, `num`), active trip highlighted.
- [ ] Step 4: build + lint → pass; commit `feat(web): console form and recent trips`.

### Task 4: Right panel — trip header, recommendation, routes table

**Files:** Create `src/components/TripHeader.tsx`, `src/components/RoutesTable.tsx`, `src/components/Recommendation.tsx`; Modify `src/components/ResultsPanel.tsx`, `src/components/IntervalToggle.tsx`, `src/components/RiskStrip.tsx`; Delete `RouteCard.tsx`, `RecommendationBanner.tsx`

**Interfaces — Consumes:** Task 1 `routeRows`, `formatRiskMiles`, `shortPlace`.

- [ ] Step 1: TripHeader: `Origin → Destination` (truncate), meta line departure · load · generated time; IntervalToggle as a segmented control labelled "Checkpoint every".
- [ ] Step 2: Recommendation: white panel with 3 px left accent border, "Recommended · Route X", reason verbatim; unsafe → red alert above; fewer than 3 routes → muted note.
- [ ] Step 3: RoutesTable: columns Route (swatch + id + via, truncated), Dist, Time, Severe, High, Avg, Worst (risk badge); thin RiskStrip under each row; recommended row marked with a check; row click selects, hover calls `onHoverRoute`; selected row has accent left border + slate-50 background; keyboard: rows are buttons.
- [ ] Step 4: build + lint + vitest → pass; commit `feat(web): routes comparison table`.

### Task 5: Checkpoint table and map highlight

**Files:** Create `src/components/CheckpointTable.tsx`; Modify `src/components/MapView.tsx`, `src/pages/PlannerPage.tsx`

**Interfaces — Produces:** MapView prop `highlight: { routeId: string; mile: number } | null` — draws a ring around that checkpoint.

- [ ] Step 1: CheckpointTable for the selected route: Mile, ETA, Wind (gust), Rain, Snow, Temp, Risk badge; `title` lists drivers; sticky header; scrolls within the panel; hover sets highlight.
- [ ] Step 2: MapView: extra ScatterplotLayer `checkpoint-highlight` (radius 11 px, stroked accent, no fill) for `highlight`.
- [ ] Step 3: build + lint → pass; commit `feat(web): checkpoint table with map highlight`.

### Task 6: Map chrome and states

**Files:** Modify `src/components/ForecastSlider.tsx`, `src/components/Legend.tsx`, `src/components/CheckpointTooltip.tsx`, `src/components/States.tsx`

- [ ] Step 1: ForecastSlider docked as a full-width strip on the map's bottom edge (white, top border), heatmap toggle as a switch, accent thumb; keeps play/pause and `+N h` with time.
- [ ] Step 2: Legend as a compact single-row key; tooltip restyled to the new tokens.
- [ ] Step 3: EmptyState (right panel): one-line instruction + "Risk rules" reference tables (wind/rain/snow thresholds and the 3 load rules, values from the brief). PlanningProgress: progress line + skeleton table rows. ErrorState: inline alert with retry.
- [ ] Step 4: build + lint + vitest → pass; commit `feat(web): docked forecast timeline and states`.

### Task 7: Visual verification

- [ ] Step 1: headless Chrome screenshots at 1440×900 (empty, planning, result, unsafe if available) and 390×844 (result); fix anything broken.
- [ ] Step 2: `npm test`, `npx oxlint`, `npm run build` all green; commit any fixes.

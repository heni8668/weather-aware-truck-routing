import { HeatmapLayer } from "@deck.gl/aggregation-layers";
import type { Layer, PickingInfo } from "@deck.gl/core";
import { PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import { Map, useMap } from "@vis.gl/react-google-maps";
import { useEffect, useMemo, useState } from "react";
import { boundsOf, splitPathByStretches, type LngLat, type PathSegment } from "../lib/geo";
import { decodePolyline } from "../lib/polyline";
import { HEATMAP_COLOR_RANGE, RISK_META } from "../lib/risk";
import type { Checkpoint, Heatmap, Interval, Trip } from "../types";
import type { CheckpointHighlight } from "./CheckpointTable";
import CheckpointTooltip from "./CheckpointTooltip";
import DeckOverlay from "./DeckOverlay";
import Legend from "./Legend";

const MAP_ID = import.meta.env.VITE_GOOGLE_MAP_ID || undefined;
const US_CENTER = { lat: 39.5, lng: -98.35 };

// Muted base map (raster maps only; a Map ID uses its cloud style instead).
const MUTED_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: "geometry", stylers: [{ saturation: -80 }, { lightness: 15 }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "water", stylers: [{ color: "#c9d6e2" }] },
];

const GREY: [number, number, number, number] = [100, 116, 139, 170];
const GREY_HOVER: [number, number, number, number] = [51, 65, 85, 235];

interface Props {
  trip: Trip | null;
  interval: Interval;
  selectedRouteId: string | null;
  hoveredRouteId: string | null;
  heatmap: Heatmap | undefined;
  hour: number;
  showHeatmap: boolean;
  highlight: CheckpointHighlight | null;
  onSelectRoute: (id: string) => void;
  onHoverRoute: (id: string | null) => void;
}

interface RoutePath {
  id: string;
  label: string;
  path: LngLat[];
}

interface CheckpointDatum extends Checkpoint {
  routeId: string;
  routeLabel: string;
  selected: boolean;
}

interface Hover {
  x: number;
  y: number;
  datum: CheckpointDatum;
}

/** Fits the map to a trip's routes whenever a different trip is shown. */
function FitToTrip({ paths, tripId }: { paths: RoutePath[]; tripId: string | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !paths.length) return;
    const b = boundsOf(paths.flatMap((p) => p.path));
    map.fitBounds({ west: b.west, south: b.south, east: b.east, north: b.north }, { top: 60, bottom: 130, left: 40, right: 40 });
    // Only refit when the trip changes, not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, tripId]);
  return null;
}

export default function MapView({
  trip,
  interval,
  selectedRouteId,
  hoveredRouteId,
  heatmap,
  hour,
  showHeatmap,
  highlight,
  onSelectRoute,
  onHoverRoute,
}: Props) {
  const [hover, setHover] = useState<Hover | null>(null);
  const intervalResult = trip?.result.intervals[`${interval}`];

  const paths = useMemo<RoutePath[]>(
    () => trip?.result.routes.map((r) => ({ id: r.id, label: r.label, path: decodePolyline(r.polyline) })) ?? [],
    [trip],
  );

  const selectedSegments = useMemo<PathSegment[]>(() => {
    const route = trip?.result.routes.find((r) => r.id === selectedRouteId);
    const path = paths.find((p) => p.id === selectedRouteId)?.path;
    if (!route || !path || !intervalResult) return [];
    return splitPathByStretches(path, route.distance_miles, intervalResult.checkpoints[route.id]);
  }, [trip, paths, selectedRouteId, intervalResult]);

  const checkpoints = useMemo<CheckpointDatum[]>(() => {
    if (!trip || !intervalResult) return [];
    const data = trip.result.routes.flatMap((r) =>
      intervalResult.checkpoints[r.id].map((c) => ({ ...c, routeId: r.id, routeLabel: r.label, selected: r.id === selectedRouteId })),
    );
    // Draw the selected route's checkpoints last so they sit on top.
    return data.sort((a, b) => Number(a.selected) - Number(b.selected));
  }, [trip, intervalResult, selectedRouteId]);

  const heatIndices = useMemo(() => (heatmap ? heatmap.points.map((_, i) => i) : []), [heatmap]);

  const otherPaths = useMemo(() => paths.filter((p) => p.id !== selectedRouteId), [paths, selectedRouteId]);
  const endpoints = useMemo<{ position: LngLat; color: [number, number, number] }[]>(
    () =>
      paths.length
        ? [
            { position: paths[0].path[0], color: [16, 185, 129] },
            { position: paths[0].path[paths[0].path.length - 1], color: [15, 23, 42] },
          ]
        : [],
    [paths],
  );

  // The slider hour only feeds this layer: moving it re-weights the heatmap
  // on the GPU and never rebuilds route geometry.
  const heatmapLayer = useMemo(() => {
    if (!heatmap || !showHeatmap) return null;
    return new HeatmapLayer<number>({
      id: "weather-heatmap",
      data: heatIndices,
      getPosition: (i) => [heatmap.points[i][1], heatmap.points[i][0]],
      getWeight: (i) => heatmap.values[hour]?.[i] ?? 0,
      aggregation: "MEAN",
      colorDomain: [0, 4],
      colorRange: HEATMAP_COLOR_RANGE,
      radiusPixels: 55,
      intensity: 1,
      threshold: 0.02,
      opacity: 0.75,
      updateTriggers: { getWeight: hour },
    });
  }, [heatmap, heatIndices, hour, showHeatmap]);

  const routeLayers = useMemo(() => {
    const list: Layer[] = [];
    if (!trip) return list;

    list.push(
      new PathLayer<RoutePath>({
        id: "routes-other",
        data: otherPaths,
        getPath: (d) => d.path,
        getColor: (d) => (d.id === hoveredRouteId ? GREY_HOVER : GREY),
        getWidth: (d) => (d.id === hoveredRouteId ? 7 : 5),
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
        pickable: true,
        onClick: ({ object }) => object && onSelectRoute(object.id),
        onHover: ({ object }) => onHoverRoute(object?.id ?? null),
        updateTriggers: { getColor: hoveredRouteId, getWidth: hoveredRouteId },
      }),
      new PathLayer<PathSegment>({
        id: "route-selected-casing",
        data: selectedSegments,
        getPath: (d) => d.path,
        getColor: [255, 255, 255, 255],
        getWidth: 11,
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
      }),
      new PathLayer<PathSegment>({
        id: "route-selected",
        data: selectedSegments,
        getPath: (d) => d.path,
        getColor: (d) => [...RISK_META[d.level].rgb, 255],
        getWidth: 7,
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
      }),
      new ScatterplotLayer<CheckpointDatum>({
        id: "checkpoints",
        data: checkpoints,
        getPosition: (d) => [d.lng, d.lat],
        getFillColor: (d) => [...RISK_META[d.level].rgb, d.selected ? 255 : 170],
        getLineColor: [255, 255, 255, 255],
        getRadius: (d) => (d.selected ? 6 : 3.5),
        radiusUnits: "pixels",
        lineWidthUnits: "pixels",
        getLineWidth: (d) => (d.selected ? 2 : 1),
        stroked: true,
        pickable: true,
        autoHighlight: true,
        highlightColor: [15, 23, 42, 90],
        onHover: (info: PickingInfo<CheckpointDatum>) =>
          setHover(info.object ? { x: info.x, y: info.y, datum: info.object } : null),
        onClick: ({ object }) => object && onSelectRoute(object.routeId),
      }),
      new ScatterplotLayer<{ position: LngLat; color: [number, number, number] }>({
        id: "endpoints",
        data: endpoints,
        getPosition: (d) => d.position,
        getFillColor: (d) => d.color,
        getLineColor: [255, 255, 255],
        getRadius: 9,
        radiusUnits: "pixels",
        getLineWidth: 3,
        lineWidthUnits: "pixels",
        stroked: true,
      }),
    );
    return list;
  }, [trip, otherPaths, endpoints, hoveredRouteId, selectedSegments, checkpoints, onSelectRoute, onHoverRoute]);

  // The checkpoint hovered in the table, ringed on the map.
  const highlightLayer = useMemo(() => {
    const point = highlight && intervalResult?.checkpoints[highlight.routeId]?.find((c) => c.mile === highlight.mile);
    if (!point) return null;
    return new ScatterplotLayer<Checkpoint>({
      id: "checkpoint-highlight",
      data: [point],
      getPosition: (d) => [d.lng, d.lat],
      getRadius: 12,
      radiusUnits: "pixels",
      filled: false,
      stroked: true,
      getLineColor: [37, 99, 235, 255],
      getLineWidth: 3,
      lineWidthUnits: "pixels",
    });
  }, [highlight, intervalResult]);

  const layers = useMemo(() => {
    const list: Layer[] = heatmapLayer ? [heatmapLayer, ...routeLayers] : [...routeLayers];
    if (highlightLayer) list.push(highlightLayer);
    return list;
  }, [heatmapLayer, routeLayers, highlightLayer]);

  if (!import.meta.env.VITE_GOOGLE_MAPS_API_KEY) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-200 p-6 text-center text-sm text-slate-600">
        Map unavailable: set <code className="mx-1 rounded bg-white px-1">VITE_GOOGLE_MAPS_API_KEY</code> in frontend/.env.local.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full" onMouseLeave={() => setHover(null)}>
      <Map
        defaultCenter={US_CENTER}
        defaultZoom={4}
        mapId={MAP_ID}
        styles={MAP_ID ? undefined : MUTED_STYLE}
        gestureHandling="greedy"
        disableDefaultUI
        zoomControl
        clickableIcons={false}
        className="h-full w-full"
      >
        <DeckOverlay layers={layers} interleaved={Boolean(MAP_ID)} />
        <FitToTrip paths={paths} tripId={trip?.id} />
      </Map>
      {hover && (
        <CheckpointTooltip x={hover.x} y={hover.y} routeLabel={hover.datum.routeLabel} checkpoint={hover.datum} />
      )}
      {trip && (
        <div className="absolute top-3 right-3 hidden sm:block">
          <Legend showHeatmap={showHeatmap && Boolean(heatmap)} />
        </div>
      )}
    </div>
  );
}

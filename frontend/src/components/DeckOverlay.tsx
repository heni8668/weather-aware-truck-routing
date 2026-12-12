import type { Layer } from "@deck.gl/core";
import { GoogleMapsOverlay } from "@deck.gl/google-maps";
import { useMap } from "@vis.gl/react-google-maps";
import { useEffect, useMemo } from "react";

interface Props {
  layers: Layer[];
  interleaved: boolean;
}

/** Renders deck.gl layers on top of (or interleaved with) the Google map. */
export default function DeckOverlay({ layers, interleaved }: Props) {
  const map = useMap();
  const overlay = useMemo(() => new GoogleMapsOverlay({ interleaved }), [interleaved]);

  useEffect(() => {
    if (!map) return;
    overlay.setMap(map);
    return () => overlay.setMap(null);
  }, [map, overlay]);

  useEffect(() => {
    overlay.setProps({ layers });
  }, [overlay, layers]);

  useEffect(() => () => overlay.finalize(), [overlay]);

  return null;
}

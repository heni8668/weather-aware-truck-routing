import { useQuery } from "@tanstack/react-query";
import { getHeatmap } from "../api/client";

/** Corridor heatmap for a trip: fetched once, never refetched (it is stored server-side). */
export function useHeatmap(tripId: string | undefined) {
  return useQuery({
    queryKey: ["heatmap", tripId],
    queryFn: () => getHeatmap(tripId!),
    enabled: Boolean(tripId),
    staleTime: Infinity,
  });
}

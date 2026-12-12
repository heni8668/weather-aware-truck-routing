import { useQuery } from "@tanstack/react-query";
import { getHealth } from "../api/client";

export type ApiHealth = "checking" | "online" | "offline";

/** Live status of the Django API, re-checked every minute. */
export function useApiHealth(): ApiHealth {
  const { isPending, isError } = useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    refetchInterval: 60_000,
    retry: false,
  });
  if (isPending) return "checking";
  return isError ? "offline" : "online";
}

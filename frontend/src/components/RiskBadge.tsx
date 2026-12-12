import { RISK_META } from "../lib/risk";
import type { RiskLevel } from "../types";

/** Risk level as a coloured square plus its label (never colour alone). */
export default function RiskBadge({ level, title }: { level: RiskLevel; title?: string }) {
  const meta = RISK_META[level];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-700" title={title}>
      <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ backgroundColor: meta.color }} />
      {meta.label}
    </span>
  );
}

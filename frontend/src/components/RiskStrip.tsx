import { formatDateTime } from "../lib/format";
import { RISK_META } from "../lib/risk";
import type { Checkpoint } from "../types";

/** Horizontal bar: each checkpoint's stretch, width ∝ miles, coloured by risk. */
export default function RiskStrip({ checkpoints }: { checkpoints: Checkpoint[] }) {
  const total = checkpoints.reduce((sum, c) => sum + c.stretch_miles, 0) || 1;
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200" role="img" aria-label="Risk along the route">
      {checkpoints.map((c) => (
        <div
          key={c.mile}
          style={{ width: `${(c.stretch_miles / total) * 100}%`, backgroundColor: RISK_META[c.level].color }}
          title={`Mile ${Math.round(c.mile)} · ${RISK_META[c.level].label} · ETA ${formatDateTime(c.eta)}`}
        />
      ))}
    </div>
  );
}

import { useState, type PointerEvent } from "react";
import { dateTime, marketName, pnlClass, signedMoney } from "../lib/format";
import type { DashboardSnapshot } from "../types";

const W = 280;
const H = 84;

/** Running profit or loss across the closed trades the API returns (up to 50). */
export function RunningTotal({ trades }: { trades: DashboardSnapshot["trade_history"] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const ordered = [...trades].reverse();
  let sum = 0;
  const totals = [0, ...ordered.map((t) => (sum += t.pnl_usd))];
  const lo = Math.min(...totals);
  const hi = Math.max(...totals);
  const x = (i: number) => (i / (totals.length - 1)) * W;
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * (H - 12);
  const trade = picked ? ordered[picked - 1] : undefined;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPicked(Math.round(((e.clientX - r.left) / r.width) * (totals.length - 1)));
  };

  return (
    <div className="running">
      <p className="num">
        <strong className={pnlClass(picked === null ? sum : totals[picked])}>
          {signedMoney(picked === null ? sum : totals[picked])}
        </strong>{" "}
        <span className="muted">
          {trade
            ? `after ${marketName(trade.symbol)} ${signedMoney(trade.pnl_usd)}, ${dateTime(trade.created_at)}`
            : `over the last ${trades.length} closed trades`}
        </span>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Running total over ${trades.length} closed trades, now ${signedMoney(sum)}. The History page lists every trade.`}
        onPointerMove={pick}
        onPointerLeave={() => setPicked(null)}
      >
        <line className="grid" x1={0} x2={W} y1={y(0)} y2={y(0)} />
        <polyline className="total-line" points={totals.map((t, i) => `${x(i)},${y(t)}`).join(" ")} />
        {picked !== null && <line className="crosshair" x1={x(picked)} x2={x(picked)} y1={0} y2={H} />}
      </svg>
    </div>
  );
}

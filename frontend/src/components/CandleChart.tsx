import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { price as fmt, signedPct, parseTime } from "../lib/format";
import type { Candle, CandleRange } from "../types";

export const RANGE_MS: Record<CandleRange, { span: number; step: number }> = {
  "1h": { span: 3_600_000, step: 60_000 },
  "6h": { span: 21_600_000, step: 300_000 },
  "24h": { span: 86_400_000, step: 900_000 },
};

export interface Level {
  label: string;
  value: number;
  tone: "stop" | "target" | "entry";
}

const AXIS_W = 78;
const AXIS_H = 24;
const PAD = 14;

function niceTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t);
  return ticks;
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

export function CandleChart({
  name,
  candles,
  range,
  levels,
  last,
}: {
  name: string;
  candles: Candle[];
  range: CandleRange;
  levels: Level[];
  last?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const watcher = new ResizeObserver(([entry]) =>
      setSize({ w: Math.floor(entry.contentRect.width), h: Math.floor(entry.contentRect.height) })
    );
    watcher.observe(node);
    return () => watcher.disconnect();
  }, []);

  const bars = useMemo(() => candles.map((c) => ({ ...c, at: parseTime(c.time).getTime() })), [candles]);
  const { w, h } = size;
  const { span, step } = RANGE_MS[range];
  const plotW = Math.max(0, w - AXIS_W);
  const plotH = Math.max(0, h - AXIS_H);
  const ready = plotW > 60 && plotH > 60 && bars.length > 0;

  // Fit the time axis to the data when the bot has not been running for the whole range.
  const end = ready ? bars[bars.length - 1].at + step : 0;
  const start = ready ? Math.max(end - span, Math.min(bars[0].at, end - step * 30)) : 0;
  let lo = Math.min(...bars.map((b) => b.low), last ?? Infinity);
  let hi = Math.max(...bars.map((b) => b.high), last ?? -Infinity);
  const margin = (hi - lo || hi * 0.002) * 0.08;
  lo -= margin;
  hi += margin;

  const x = (ms: number) => ((ms - start) / (end - start)) * plotW;
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (plotH - PAD * 2);
  const slot = ready ? (step / (end - start)) * plotW : 0;
  const body = Math.max(1, Math.min(14, slot * 0.68));

  const shown = picked !== null && bars[picked] ? bars[picked] : bars[bars.length - 1];
  const change = shown ? ((shown.close - shown.open) / shown.open) * 100 : 0;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    bars.forEach((b, i) => {
      if (Math.abs(x(b.at + step / 2) - px) < Math.abs(x(bars[best].at + step / 2) - px)) best = i;
    });
    setPicked(best);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const from = picked ?? bars.length - 1;
    setPicked(Math.min(bars.length - 1, Math.max(0, from + (e.key === "ArrowLeft" ? -1 : 1))));
  };

  const timeTicks: number[] = [];
  if (ready) {
    const choices = [5, 10, 15, 30, 60, 120, 240, 360].map((m) => m * 60_000);
    const gap = choices.find((c) => x(start + c) >= 72) ?? choices[choices.length - 1];
    for (let t = Math.ceil(start / gap) * gap; t < end; t += gap) timeTicks.push(t);
  }

  return (
    <div className="chart">
      {shown && (
        <dl className="ohlc num">
          <div>
            <dt>{picked === null ? "Latest" : "At"}</dt>
            <dd>{clock(shown.at)}</dd>
          </div>
          {(["open", "high", "low", "close"] as const).map((k) => (
            <div key={k}>
              <dt>{k[0].toUpperCase() + k.slice(1)}</dt>
              <dd>{fmt(shown[k])}</dd>
            </div>
          ))}
          <div>
            <dt>Change</dt>
            <dd className={change > 0 ? "up" : change < 0 ? "down" : ""}>{signedPct(change)}</dd>
          </div>
        </dl>
      )}
      <div className="chart-box" ref={box}>
        {ready && (
          <svg
            width={w}
            height={h}
            role="img"
            tabIndex={0}
            aria-label={`${name} price, last ${range}. Latest ${fmt(last ?? shown.close)}, low ${fmt(
              Math.min(...bars.map((b) => b.low))
            )}, high ${fmt(Math.max(...bars.map((b) => b.high)))}. Use the arrow keys to read each candle.`}
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setPicked(null)}
            onBlur={() => setPicked(null)}
            onKeyDown={onKey}
          >
            {niceTicks(lo, hi, Math.max(2, Math.floor(plotH / 56))).map((t) => (
              <g key={t}>
                <line className="grid" x1={0} x2={plotW} y1={y(t)} y2={y(t)} />
                <text className="axis" x={plotW + 8} y={y(t)} dy="0.35em">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {timeTicks.map((t) => (
              <text key={t} className="axis" x={Math.max(16, Math.min(plotW - 16, x(t)))} y={h - 7} textAnchor="middle">
                {clock(t)}
              </text>
            ))}

            {bars
              .filter((b) => b.at >= start)
              .map((b) => {
                const cx = x(b.at + step / 2);
                const up = b.close >= b.open;
                const top = y(Math.max(b.open, b.close));
                const height = Math.max(1, y(Math.min(b.open, b.close)) - top);
                return (
                  <g key={b.at} className={up ? "candle up" : "candle down"}>
                    <line x1={cx} x2={cx} y1={y(b.high)} y2={top} />
                    <line x1={cx} x2={cx} y1={top + height} y2={y(b.low)} />
                    <rect x={cx - body / 2} y={top} width={body} height={height} />
                  </g>
                );
              })}

            {levels.map((l, i) => {
              const inside = l.value >= lo && l.value <= hi;
              const above = l.value > hi;
              const ly = inside ? y(l.value) : above ? 12 : plotH - 8;
              // Levels outside the visible prices are listed at the edge instead of squashing the candles.
              const slotX = inside ? 6 : 6 + levels.slice(0, i).filter((o) => (above ? o.value > hi : o.value < lo)).length * 150;
              return (
                <g key={l.label} className={`level ${l.tone}`}>
                  {inside && <line x1={0} x2={plotW} y1={ly} y2={ly} />}
                  <text x={slotX} y={inside ? ly - 5 : ly}>
                    {l.label} {fmt(l.value)}
                    {!inside && (above ? " ↑" : " ↓")}
                  </text>
                </g>
              );
            })}

            {last !== undefined && (
              <g className="last">
                <line x1={0} x2={plotW} y1={y(last)} y2={y(last)} />
                <rect x={plotW + 1} y={y(last) - 10} width={AXIS_W - 1} height={20} />
                <text x={plotW + 8} y={y(last)} dy="0.35em">
                  {fmt(last)}
                </text>
              </g>
            )}

            {picked !== null && bars[picked] && (
              <line
                className="crosshair"
                x1={x(bars[picked].at + step / 2)}
                x2={x(bars[picked].at + step / 2)}
                y1={0}
                y2={plotH}
              />
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

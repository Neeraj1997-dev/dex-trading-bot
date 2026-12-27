import { useState } from "react";
import { Empty, PageHeader, PriceTrack, Status } from "../components/ui";
import { ago, dateTime, humanize, marketName } from "../lib/format";
import type { Signal } from "../types";

type Decide = (signal: Signal, approve: boolean) => void;

export function PendingSignal({ signal: s, busy, onDecide }: { signal: Signal; busy: boolean; onDecide: Decide }) {
  return (
    <article className="pending">
      <div className="row-top">
        <div>
          <strong>
            {humanize(s.decision)} {marketName(s.symbol)}
          </strong>
          <span className="muted">
            {s.confidence}% confident, {s.risk_level.toLowerCase()} risk, {ago(s.created_at)}
          </span>
        </div>
        <div className="btn-group">
          <button className="btn" disabled={busy} onClick={() => onDecide(s, false)}>
            Reject
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={() => onDecide(s, true)}>
            Approve
          </button>
        </div>
      </div>
      <p>{s.reasoning_summary}</p>
      <PriceTrack stop={s.stop_loss} target={s.take_profit} entry={s.entry_price} />
    </article>
  );
}

const FILTERS = [
  ["all", "All"],
  ["traded", "Traded"],
  ["rejected", "Stopped by risk checks"],
  ["none", "No trade"],
] as const;
type Filter = (typeof FILTERS)[number][0];

function matches(s: Signal, filter: Filter): boolean {
  if (filter === "traded") return s.status === "EXECUTED";
  if (filter === "rejected") return s.status === "RISK_REJECTED";
  if (filter === "none") return s.decision === "NO_TRADE";
  return true;
}

export function Signals({ signals, busy, onDecide }: { signals: Signal[]; busy: boolean; onDecide: Decide }) {
  const [filter, setFilter] = useState<Filter>("all");
  const pending = signals.filter((s) => s.status === "PENDING_APPROVAL");
  const decided = signals.filter((s) => s.status !== "PENDING_APPROVAL");
  const shown = decided.filter((s) => matches(s, filter));

  return (
    <>
      <PageHeader title="Signals" hint="What the AI suggested, why, and what happened next." />
      {pending.length > 0 && (
        <section className="panel needs-you">
          <div className="panel-head">
            <h2>Waiting for you</h2>
          </div>
          {pending.map((s) => (
            <PendingSignal key={s.id} signal={s} busy={busy} onDecide={onDecide} />
          ))}
        </section>
      )}
      <div className="filters" role="group" aria-label="Filter signals">
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label} <span className="num">{decided.filter((s) => matches(s, id)).length}</span>
          </button>
        ))}
      </div>
      <section className="panel">
        {shown.length === 0 ? (
          <Empty
            title={filter === "all" ? "No signals yet" : "Nothing here"}
            hint={
              filter === "all"
                ? "They appear after the bot finishes a trading cycle."
                : "None of the latest signals match this filter."
            }
          />
        ) : (
          <ul className="rows">
            {shown.map((s) => (
              <li key={s.id}>
                <details className="signal">
                  <summary>
                    <span>
                      <strong>
                        {s.decision === "NO_TRADE"
                          ? marketName(s.symbol)
                          : `${humanize(s.decision)} ${marketName(s.symbol)}`}
                      </strong>
                      <span className="muted">{s.confidence}% confident</span>
                    </span>
                    <span className="row-end">
                      <Status value={s.status} label={s.decision === "NO_TRADE" ? "No trade" : undefined} />
                      <time className="muted" dateTime={s.created_at}>
                        {dateTime(s.created_at)}
                      </time>
                    </span>
                  </summary>
                  <div className="signal-body">
                    <p>{s.reasoning_summary || "No reasoning was recorded."}</p>
                    {s.risk_rejections && s.risk_rejections.length > 0 && (
                      <div className="notice warn">
                        <strong>Why it was stopped</strong>
                        <ul>
                          {s.risk_rejections.map((r) => (
                            <li key={r.code}>{r.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {s.decision !== "NO_TRADE" && (
                      <PriceTrack stop={s.stop_loss} target={s.take_profit} entry={s.entry_price} />
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

import { useEffect, useState } from "react";
import { api } from "../api/client";
import { CandleChart, RANGE_MS, type Level } from "../components/CandleChart";
import { RunningTotal } from "../components/RunningTotal";
import { Empty, Meter, PriceTrack, Status } from "../components/ui";
import {
  ago,
  compact,
  dateTime,
  humanize,
  isRunning,
  marketName,
  money,
  pnlClass,
  price,
  signedMoney,
  signedPct,
} from "../lib/format";
import type { Candle, CandleRange, DashboardSnapshot, Signal } from "../types";
import { latestMarkets } from "./Markets";
import { PendingSignal } from "./Signals";

const STEPS = [
  ["OBSERVE", "Prices"],
  ["ANALYZE", "Analyse"],
  ["RISK", "Risk"],
  ["ACT", "Order"],
] as const;

function AccountStrip({ data }: { data: DashboardSnapshot }) {
  const { portfolio: p } = data;
  const decided = p.wins + p.losses;
  return (
    <section className="account" aria-label="Account">
      <h1 className="sr-only">Terminal</h1>
      <dl>
        <div className="account-main">
          <dt>Portfolio value</dt>
          <dd className="num">{money(p.total_value_usd)}</dd>
        </div>
        <div>
          <dt>Open trades</dt>
          <dd className={`num ${pnlClass(p.unrealized_pnl_usd)}`}>{signedMoney(p.unrealized_pnl_usd)}</dd>
        </div>
        <div>
          <dt>Closed today</dt>
          <dd className={`num ${pnlClass(p.daily_pnl_usd)}`}>{signedMoney(p.daily_pnl_usd)}</dd>
        </div>
        <div>
          <dt>All closed trades</dt>
          <dd className={`num ${pnlClass(p.realized_pnl_usd)}`}>{signedMoney(p.realized_pnl_usd)}</dd>
        </div>
        <div>
          <dt>Available</dt>
          <dd className="num">{money(p.available_balance_usd)}</dd>
        </div>
        <div>
          <dt>In trades</dt>
          <dd className="num">{money(p.invested_usd)}</dd>
        </div>
        <div>
          <dt>Win rate</dt>
          <dd className="num">{decided ? `${p.win_rate.toFixed(0)}% (${p.wins} of ${decided})` : "No trades"}</dd>
        </div>
      </dl>
    </section>
  );
}

function Watchlist({
  data,
  selected,
  onSelect,
}: {
  data: DashboardSnapshot;
  selected?: string;
  onSelect: (symbol: string) => void;
}) {
  const markets = latestMarkets(data);
  return (
    <section className="pane">
      <h2>Markets</h2>
      {markets.length === 0 ? (
        <Empty title="No prices yet" hint="Check the exchange connection in Settings." />
      ) : (
        <ul className="watch">
          {markets.map((m) => (
            <li key={m.symbol}>
              <button type="button" aria-pressed={m.symbol === selected} onClick={() => onSelect(m.symbol)}>
                <strong>{marketName(m.symbol)}</strong>
                <span className="num">{price(m.price)}</span>
                <span className="muted">{m.stale ? `Old, ${ago(m.timestamp)}` : `Vol ${compact(m.volume_24h)}`}</span>
                <span className={`num ${pnlClass(m.price_change_24h_pct)}`}>{signedPct(m.price_change_24h_pct)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RiskPane({ data }: { data: DashboardSnapshot }) {
  const { portfolio: p, positions, bot } = data;
  const limits = bot.risk_limits;
  const lost = Math.max(0, -p.daily_pnl_usd);
  const base = p.available_balance_usd + p.invested_usd;
  const exposure = base > 0 ? (p.invested_usd / base) * 100 : 0;
  return (
    <section className="pane">
      <div className="pane-head">
        <h2>Risk used</h2>
        <a href="#settings">Edit limits</a>
      </div>
      <div className="pane-body meters">
        <Meter
          label="Loss today"
          used={lost}
          limit={limits.max_daily_loss_usd}
          text={`${money(lost)} of ${money(limits.max_daily_loss_usd)}`}
        />
        <Meter
          label="In trades"
          used={exposure}
          limit={limits.max_portfolio_exposure_pct}
          text={`${exposure.toFixed(1)}% of ${limits.max_portfolio_exposure_pct}%`}
        />
        <Meter
          label="Positions"
          used={positions.length}
          limit={limits.max_open_positions}
          text={`${positions.length} of ${limits.max_open_positions}`}
        />
      </div>
    </section>
  );
}

function CyclePane({ data, busy, onRunCycle }: { data: DashboardSnapshot; busy: boolean; onRunCycle: () => void }) {
  const { agent } = data;
  const current = STEPS.findIndex(([id]) => id === agent.step);
  return (
    <section className="pane">
      <div className="pane-head">
        <h2>Trading cycle</h2>
        <Status value={agent.step} />
      </div>
      <ol className="steps">
        {STEPS.map(([id, label], i) => (
          <li
            key={id}
            className={agent.step === "DONE" || i < current ? "done" : i === current ? "current" : ""}
            aria-current={i === current ? "step" : undefined}
          >
            {label}
          </li>
        ))}
      </ol>
      <div className="pane-body cycle">
        <p>{agent.detail || "The agent hasn't run yet."}</p>
        <p className="muted">
          {agent.last_run_at ? `Last run ${ago(agent.last_run_at)}` : "No runs yet"}
          {agent.runs > 0 && `, ${agent.runs.toLocaleString()} in total`}
        </p>
        <button
          className="btn btn-sm"
          disabled={busy || !isRunning(data)}
          title={isRunning(data) ? undefined : "Start the bot first"}
          onClick={onRunCycle}
        >
          Run cycle now
        </button>
      </div>
    </section>
  );
}

function ChartPane({ data, symbol }: { data: DashboardSnapshot; symbol?: string }) {
  const [range, setRange] = useState<CandleRange>("6h");
  const [loaded, setLoaded] = useState<{ symbol: string; range: CandleRange; candles: Candle[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!symbol) return;
    let stale = false;
    const load = () => {
      if (document.hidden) return;
      api.candles(symbol, range).then(
        (candles) => {
          if (stale) return;
          setLoaded({ symbol, range, candles });
          setError("");
        },
        (err: Error) => {
          if (!stale) setError(err.message);
        }
      );
    };
    setError("");
    load();
    const id = setInterval(load, 15_000); // the bot stores a price every 15 seconds
    return () => {
      stale = true;
      clearInterval(id);
    };
  }, [symbol, range]);

  const market = latestMarkets(data).find((m) => m.symbol === symbol);
  const position = data.positions.find((p) => p.symbol === symbol);
  const levels: Level[] = position
    ? [
        { label: "Entry", value: position.entry_price, tone: "entry" },
        { label: "Stop", value: position.stop_loss, tone: "stop" },
        { label: "Target", value: position.take_profit, tone: "target" },
      ]
    : [];
  const same = loaded?.symbol === symbol ? loaded : null;

  return (
    <section className="pane chart-pane">
      <div className="pane-head chart-head">
        <div>
          <h2>{symbol ? marketName(symbol) : "Price"}</h2>
          {market && (
            <>
              <span className="quote num">{price(market.price)}</span>
              <span className={`num ${pnlClass(market.price_change_24h_pct)}`}>
                {signedPct(market.price_change_24h_pct)} in 24h
              </span>
              {market.stale && <Status value="STALE" label="Old price" />}
            </>
          )}
        </div>
        <div className="segments" role="group" aria-label="Time range">
          {(Object.keys(RANGE_MS) as CandleRange[]).map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
      </div>
      {same && same.candles.length > 0 ? (
        <CandleChart
          name={marketName(same.symbol)}
          candles={same.candles}
          range={same.range}
          levels={levels}
          last={market?.price}
        />
      ) : (
        <div className="chart-empty">
          {error ? (
            <Empty title="The chart didn't load" hint={`${error}. It tries again every 15 seconds.`} />
          ) : same ? (
            <Empty title="No prices in this range" hint="Candles build up while the bot's API is running." />
          ) : symbol ? (
            <p className="muted">Loading prices…</p>
          ) : (
            <Empty title="No market selected" hint="Prices appear once the exchange is connected." />
          )}
        </div>
      )}
    </section>
  );
}

type Dock = "positions" | "orders" | "history";

function DockPane({ data, onSelect }: { data: DashboardSnapshot; onSelect: (symbol: string) => void }) {
  const [dock, setDock] = useState<Dock>("positions");
  const { positions, orders, trade_history: trades } = data;
  const tabs: [Dock, string, number][] = [
    ["positions", "Positions", positions.length],
    ["orders", "Orders", orders.length],
    ["history", "History", trades.length],
  ];
  const market = (symbol: string) => (
    <button type="button" className="link" onClick={() => onSelect(symbol)}>
      {marketName(symbol)}
    </button>
  );

  return (
    <section className="pane dock">
      <div className="pane-head">
        <div className="segments" role="group" aria-label="Show">
          {tabs.map(([id, label, count]) => (
            <button key={id} type="button" aria-pressed={dock === id} onClick={() => setDock(id)}>
              {label} <span className="num">{count}</span>
            </button>
          ))}
        </div>
        <a href={`#${dock}`}>Full page</a>
      </div>
      <div className="dock-scroll">
        {dock === "positions" &&
          (positions.length === 0 ? (
            <Empty
              title="No open positions"
              hint={isRunning(data) ? "The bot is looking for trades." : "Start the bot to look for trades."}
            />
          ) : (
            <table className="data">
              <thead>
                <tr>
                  <th>Market</th>
                  <th>Side</th>
                  <th className="right">Size</th>
                  <th className="right">Entry</th>
                  <th className="right">Now</th>
                  <th className="right">Stop</th>
                  <th className="track-col">Stop to target</th>
                  <th>Target</th>
                  <th className="right">Profit or loss</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.id}>
                    <td data-label="Market">{market(p.symbol)}</td>
                    <td data-label="Side">{p.side === "BUY" ? "Long" : "Short"}</td>
                    <td data-label="Size" className="num right">
                      {money(p.size_usd)}
                    </td>
                    <td data-label="Entry" className="num right">
                      {price(p.entry_price)}
                    </td>
                    <td data-label="Now" className="num right">
                      {price(p.current_price)}
                    </td>
                    <td data-label="Stop" className="num right">
                      {price(p.stop_loss)}
                    </td>
                    <td className="track-col">
                      <PriceTrack
                        bare
                        stop={p.stop_loss}
                        target={p.take_profit}
                        entry={p.entry_price}
                        current={p.current_price}
                      />
                    </td>
                    <td data-label="Target" className="num">
                      {price(p.take_profit)}
                    </td>
                    <td data-label="Profit or loss" className={`num right ${pnlClass(p.unrealized_pnl_usd)}`}>
                      <strong>{signedMoney(p.unrealized_pnl_usd)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {dock === "orders" &&
          (orders.length === 0 ? (
            <Empty title="No orders yet" hint="An order is created when a signal is traded." />
          ) : (
            <table className="data">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Market</th>
                  <th>Side</th>
                  <th className="right">Size</th>
                  <th className="right">Fill price</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 20).map((o) => (
                  <tr key={o.id}>
                    <td data-label="Time">{dateTime(o.created_at)}</td>
                    <td data-label="Market">{market(o.symbol)}</td>
                    <td data-label="Side">{humanize(o.side)}</td>
                    <td data-label="Size" className="num right">
                      {money(o.size_usd)}
                    </td>
                    <td data-label="Fill price" className="num right">
                      {o.filled_price != null ? price(o.filled_price) : "Not filled"}
                    </td>
                    <td data-label="Status">
                      <Status value={o.status} />
                      {o.failure_reason && <span className="muted"> {humanize(o.failure_reason)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {dock === "history" &&
          (trades.length === 0 ? (
            <Empty title="No closed trades yet" hint="A trade closes at its stop-loss or take-profit." />
          ) : (
            <table className="data">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Market</th>
                  <th>Closed by</th>
                  <th className="right">Entry</th>
                  <th className="right">Exit</th>
                  <th className="right">Profit or loss</th>
                </tr>
              </thead>
              <tbody>
                {trades.slice(0, 20).map((t) => (
                  <tr key={t.id}>
                    <td data-label="Time">{dateTime(t.created_at)}</td>
                    <td data-label="Market">{market(t.symbol)}</td>
                    <td data-label="Closed by">{humanize(t.reason)}</td>
                    <td data-label="Entry" className="num right">
                      {price(t.entry_price)}
                    </td>
                    <td data-label="Exit" className="num right">
                      {price(t.exit_price)}
                    </td>
                    <td data-label="Profit or loss" className={`num right ${pnlClass(t.pnl_usd)}`}>
                      <strong>{signedMoney(t.pnl_usd)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
      </div>
    </section>
  );
}

export function Overview({
  data,
  busy,
  decideLocked,
  onRunCycle,
  onDecide,
}: {
  data: DashboardSnapshot;
  busy: boolean;
  decideLocked: boolean;
  onRunCycle: () => void;
  onDecide: (signal: Signal, approve: boolean) => void;
}) {
  const [choice, setChoice] = useState<string | null>(null);
  const symbols = latestMarkets(data).map((m) => m.symbol);
  const symbol =
    choice && symbols.includes(choice) ? choice : (symbols.find((s) => s === data.positions[0]?.symbol) ?? symbols[0]);
  const pending = data.signals.filter((s) => s.status === "PENDING_APPROVAL");
  const decided = data.signals.filter((s) => s.status !== "PENDING_APPROVAL").slice(0, 12);

  return (
    <div className="terminal">
      <AccountStrip data={data} />
      <div className="side-left">
        <Watchlist data={data} selected={symbol} onSelect={setChoice} />
        <RiskPane data={data} />
        <CyclePane data={data} busy={busy} onRunCycle={onRunCycle} />
      </div>
      <div className="center">
        <ChartPane data={data} symbol={symbol} />
        <DockPane data={data} onSelect={setChoice} />
      </div>
      <div className="side-right">
        <section className={pending.length ? "pane approvals waiting" : "pane approvals"}>
          <h2>{pending.length ? `Waiting for you (${pending.length})` : "Approvals"}</h2>
          {pending.length ? (
            pending.map((s) => <PendingSignal key={s.id} signal={s} busy={decideLocked} onDecide={onDecide} />)
          ) : (
            <p className="pane-body muted">
              {data.bot.mode === "MANUAL_APPROVAL"
                ? "No trades are waiting for your approval."
                : "This mode trades without asking. Use Manual approval to review each trade first."}
            </p>
          )}
        </section>
        <section className="pane">
          <div className="pane-head">
            <h2>Running total</h2>
          </div>
          {data.trade_history.length < 2 ? (
            <p className="pane-body muted">The chart starts after two closed trades.</p>
          ) : (
            <RunningTotal trades={data.trade_history} />
          )}
        </section>
        <section className="pane feed">
          <div className="pane-head">
            <h2>Signals</h2>
            <a href="#signals">All signals</a>
          </div>
          {decided.length === 0 ? (
            <Empty title="No signals yet" hint="They appear after a trading cycle." />
          ) : (
            <ul>
              {decided.map((s) => (
                <li key={s.id}>
                  <span>
                    <strong>
                      {s.decision === "NO_TRADE" ? marketName(s.symbol) : `${humanize(s.decision)} ${marketName(s.symbol)}`}
                    </strong>{" "}
                    <span className="muted num">{s.confidence}%</span>
                  </span>
                  <Status value={s.status} label={s.decision === "NO_TRADE" ? "No trade" : undefined} />
                  <span className="muted num">{ago(s.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

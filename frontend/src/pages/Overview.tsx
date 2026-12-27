import { Empty, Meter, PriceTrack, Status } from "../components/ui";
import {
  ago,
  humanize,
  isRunning,
  marketName,
  money,
  pnlClass,
  price,
  signedMoney,
  signedPct,
} from "../lib/format";
import type { DashboardSnapshot, Signal, Tab } from "../types";
import { latestMarkets } from "./Markets";
import { PendingSignal } from "./Signals";

const STEPS = [
  ["OBSERVE", "Read prices"],
  ["ANALYZE", "Analyse"],
  ["RISK", "Check risk"],
  ["ACT", "Place order"],
] as const;

function AgentCard({ data, busy, onRunCycle }: { data: DashboardSnapshot; busy: boolean; onRunCycle: () => void }) {
  const { agent } = data;
  const current = STEPS.findIndex(([id]) => id === agent.step);
  return (
    <section className="panel">
      <div className="panel-head">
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
      <p className="agent-detail">{agent.detail || "The agent hasn't run yet."}</p>
      <div className="panel-foot">
        <span className="muted">
          {agent.last_run_at ? `Last run ${ago(agent.last_run_at)}` : "No runs yet"}
          {agent.runs > 0 && `, ${agent.runs.toLocaleString()} in total`}
        </span>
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

function RiskBudget({ data }: { data: DashboardSnapshot }) {
  const { portfolio: p, positions, bot } = data;
  const limits = bot.risk_limits;
  const lost = Math.max(0, -p.daily_pnl_usd);
  const base = p.available_balance_usd + p.invested_usd;
  const exposure = base > 0 ? (p.invested_usd / base) * 100 : 0;
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Risk used</h2>
        <a href="#settings">Edit limits</a>
      </div>
      <div className="panel-body meters">
        <Meter
          label="Loss today"
          used={lost}
          limit={limits.max_daily_loss_usd}
          text={`${money(lost)} of ${money(limits.max_daily_loss_usd)}`}
        />
        <Meter
          label="Money in trades"
          used={exposure}
          limit={limits.max_portfolio_exposure_pct}
          text={`${exposure.toFixed(1)}% of ${limits.max_portfolio_exposure_pct}%`}
        />
        <Meter
          label="Open positions"
          used={positions.length}
          limit={limits.max_open_positions}
          text={`${positions.length} of ${limits.max_open_positions}`}
        />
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
  onNavigate,
}: {
  data: DashboardSnapshot;
  busy: boolean;
  decideLocked: boolean;
  onRunCycle: () => void;
  onDecide: (signal: Signal, approve: boolean) => void;
  onNavigate: (tab: Tab) => void;
}) {
  const { portfolio: p, positions, signals } = data;
  const pending = signals.filter((s) => s.status === "PENDING_APPROVAL");
  const markets = latestMarkets(data);
  const recent = signals.filter((s) => s.status !== "PENDING_APPROVAL").slice(0, 5);

  return (
    <>
      <section className="worth" aria-label="Portfolio">
        <div>
          <h1>Portfolio value</h1>
          <div className="worth-total num">{money(p.total_value_usd)}</div>
        </div>
        <dl className="figures">
          <div>
            <dt>Closed today</dt>
            <dd className={`num ${pnlClass(p.daily_pnl_usd)}`}>{signedMoney(p.daily_pnl_usd)}</dd>
          </div>
          <div>
            <dt>Open trades</dt>
            <dd className={`num ${pnlClass(p.unrealized_pnl_usd)}`}>{signedMoney(p.unrealized_pnl_usd)}</dd>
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
            <dt>Win rate</dt>
            <dd className="num">
              {p.wins + p.losses > 0 ? `${p.win_rate.toFixed(0)}%` : "No trades"}
              {p.wins + p.losses > 0 && (
                <small>
                  {p.wins} won, {p.losses} lost
                </small>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {pending.length > 0 && (
        <section className="panel needs-you">
          <div className="panel-head">
            <h2>
              {pending.length === 1 ? "1 trade needs" : `${pending.length} trades need`} your approval
            </h2>
          </div>
          {pending.map((s) => (
            <PendingSignal key={s.id} signal={s} busy={decideLocked} onDecide={onDecide} />
          ))}
        </section>
      )}

      <div className="columns">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Open positions</h2>
              {positions.length > 0 && <a href="#positions">All positions</a>}
            </div>
            {positions.length === 0 ? (
              <Empty
                title="No open positions"
                hint={
                  isRunning(data)
                    ? "The bot opens one when a signal passes the risk checks."
                    : "Start the bot to look for trades."
                }
              />
            ) : (
              <ul className="rows">
                {positions.slice(0, 4).map((pos) => (
                  <li key={pos.id} className="position-row">
                    <div className="row-top">
                      <div>
                        <strong>{marketName(pos.symbol)}</strong>
                        <span className="muted">
                          {pos.side === "BUY" ? "Long" : "Short"} {money(pos.size_usd)}
                        </span>
                      </div>
                      <div className="row-end">
                        <span className="num">{price(pos.current_price)}</span>
                        <strong className={`num ${pnlClass(pos.unrealized_pnl_usd)}`}>
                          {signedMoney(pos.unrealized_pnl_usd)}
                        </strong>
                      </div>
                    </div>
                    <PriceTrack
                      stop={pos.stop_loss}
                      target={pos.take_profit}
                      entry={pos.entry_price}
                      current={pos.current_price}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Recent signals</h2>
              {recent.length > 0 && <a href="#signals">All signals</a>}
            </div>
            {recent.length === 0 ? (
              <Empty title="No signals yet" hint="They appear after the bot finishes a trading cycle." />
            ) : (
              <ul className="rows">
                {recent.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="signal-row" onClick={() => onNavigate("signals")}>
                      <span>
                        <strong>{marketName(s.symbol)}</strong>
                        <span className="muted">
                          {humanize(s.decision)}, {s.confidence}% confident
                        </span>
                      </span>
                      <span className="row-end">
                        <Status
                          value={s.status}
                          label={s.decision === "NO_TRADE" ? "No trade" : undefined}
                        />
                        <span className="muted">{ago(s.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="stack">
          <RiskBudget data={data} />
          <AgentCard data={data} busy={busy} onRunCycle={onRunCycle} />
          <section className="panel">
            <div className="panel-head">
              <h2>Markets</h2>
              <a href="#markets">Details</a>
            </div>
            {markets.length === 0 ? (
              <Empty title="No prices yet" hint="Check the Delta Exchange connection in Settings." />
            ) : (
              <ul className="rows">
                {markets.map((m) => (
                  <li key={m.symbol} className="market-row">
                    <strong>{marketName(m.symbol)}</strong>
                    <span className="row-end">
                      {m.stale && <Status value="STALE" label="Old price" />}
                      <span className="num">{price(m.price)}</span>
                      <span className={`num pct ${pnlClass(m.price_change_24h_pct)}`}>
                        {signedPct(m.price_change_24h_pct)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

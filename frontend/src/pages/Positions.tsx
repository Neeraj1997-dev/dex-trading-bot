import { Empty, PageHeader, PriceTrack } from "../components/ui";
import { ago, marketName, money, pnlClass, price, signedMoney } from "../lib/format";
import type { DashboardSnapshot } from "../types";

export function Positions({ positions }: { positions: DashboardSnapshot["positions"] }) {
  return (
    <>
      <PageHeader title="Positions" hint="Each bar runs from the stop-loss to the take-profit price." />
      <section className="panel">
        {positions.length === 0 ? (
          <Empty title="No open positions" hint="Filled orders appear here until they close." />
        ) : (
          <ul className="rows">
            {positions.map((p) => (
              <li key={p.id} className="position-row">
                <div className="row-top">
                  <div>
                    <strong>{marketName(p.symbol)}</strong>
                    <span className="muted">
                      {p.side === "BUY" ? "Long" : "Short"}, opened {ago(p.opened_at)}
                    </span>
                  </div>
                  <strong className={`num position-pnl ${pnlClass(p.unrealized_pnl_usd)}`}>
                    {signedMoney(p.unrealized_pnl_usd)}
                  </strong>
                </div>
                <PriceTrack
                  stop={p.stop_loss}
                  target={p.take_profit}
                  entry={p.entry_price}
                  current={p.current_price}
                />
                <dl className="facts">
                  <div>
                    <dt>Price now</dt>
                    <dd className="num">{price(p.current_price)}</dd>
                  </div>
                  <div>
                    <dt>Size</dt>
                    <dd className="num">{money(p.size_usd)}</dd>
                  </div>
                  <div>
                    <dt>Fees</dt>
                    <dd className="num">{money(p.fees_usd + p.gas_usd)}</dd>
                  </div>
                  <div>
                    <dt>Order reference</dt>
                    <dd className="ref">{p.entry_tx_hash || "None"}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

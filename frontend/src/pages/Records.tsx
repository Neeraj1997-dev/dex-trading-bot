import { Empty, PageHeader, Status } from "../components/ui";
import { dateTime, humanize, marketName, money, pnlClass, price, signedMoney } from "../lib/format";
import type { DashboardSnapshot } from "../types";

export function Orders({ orders }: { orders: DashboardSnapshot["orders"] }) {
  return (
    <>
      <PageHeader title="Orders" hint="The latest 50 orders sent by the bot." />
      <section className="panel">
        {orders.length === 0 ? (
          <Empty title="No orders yet" hint="An order is created when a signal is traded." />
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Market</th>
                <th>Side</th>
                <th className="right">Size</th>
                <th className="right">Fill price</th>
                <th>Status</th>
                <th>Reference or error</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td data-label="Market">
                    <strong>{marketName(o.symbol)}</strong>
                  </td>
                  <td data-label="Side">{humanize(o.side)}</td>
                  <td data-label="Size" className="num right">
                    {money(o.size_usd)}
                  </td>
                  <td data-label="Fill price" className="num right">
                    {o.filled_price != null ? price(o.filled_price) : "Not filled"}
                  </td>
                  <td data-label="Status">
                    <Status value={o.status} />
                  </td>
                  <td data-label="Reference" className="ref">
                    {o.failure_reason || o.tx_hash || "None"}
                  </td>
                  <td data-label="Time">{dateTime(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

export function History({ trades }: { trades: DashboardSnapshot["trade_history"] }) {
  const total = trades.reduce((sum, t) => sum + t.pnl_usd, 0);
  return (
    <>
      <PageHeader title="History" hint="The latest 50 closed trades." />
      <section className="panel">
        {trades.length === 0 ? (
          <Empty title="No closed trades yet" hint="A trade closes when it reaches its stop-loss or take-profit." />
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Market</th>
                <th>Closed by</th>
                <th className="right">Entry</th>
                <th className="right">Exit</th>
                <th className="right">Profit or loss</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id}>
                  <td data-label="Market">
                    <strong>{marketName(t.symbol)}</strong>
                  </td>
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
                  <td data-label="Time">{dateTime(t.created_at)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>Total for these trades</td>
                <td className={`num right ${pnlClass(total)}`}>
                  <strong>{signedMoney(total)}</strong>
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </>
  );
}

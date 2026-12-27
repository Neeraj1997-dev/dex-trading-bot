import { Empty, PageHeader, Status } from "../components/ui";
import { ago, compact, marketName, pnlClass, price, signedPct } from "../lib/format";
import type { DashboardSnapshot } from "../types";

/** The API returns recent snapshots newest first; keep the newest one per market. */
export function latestMarkets(data: DashboardSnapshot): DashboardSnapshot["recent_market"] {
  const seen = new Set<string>();
  return data.recent_market
    .filter((m) => !seen.has(m.symbol) && seen.add(m.symbol))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function Markets({ data }: { data: DashboardSnapshot }) {
  const markets = latestMarkets(data);
  return (
    <>
      <PageHeader title="Markets" hint="Prices from the bot's exchange connection." />
      <section className="panel">
        {markets.length === 0 ? (
          <Empty title="No prices yet" hint="Check the Delta Exchange connection in Settings." />
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Market</th>
                <th className="right">Price</th>
                <th className="right">24h change</th>
                <th className="right">24h volume</th>
                <th className="right">Liquidity</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => (
                <tr key={m.symbol}>
                  <td data-label="Market">
                    <span>
                      <strong>{marketName(m.symbol)}</strong> <span className="muted">{m.symbol}</span>
                    </span>
                  </td>
                  <td data-label="Price" className="num right">
                    {price(m.price)}
                  </td>
                  <td data-label="24h change" className={`num right ${pnlClass(m.price_change_24h_pct)}`}>
                    {signedPct(m.price_change_24h_pct)}
                  </td>
                  <td data-label="24h volume" className="num right">
                    {compact(m.volume_24h)}
                  </td>
                  <td data-label="Liquidity" className="num right">
                    ${compact(m.liquidity_usd)}
                  </td>
                  <td data-label="Updated">
                    <Status value={m.stale ? "STALE" : "LIVE"} label={`${m.stale ? "Old, " : ""}${ago(m.timestamp)}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

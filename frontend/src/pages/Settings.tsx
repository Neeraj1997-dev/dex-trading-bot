import { useState, type FormEvent } from "react";
import { PageHeader, Status } from "../components/ui";
import { marketName, MODES, type Mode } from "../lib/format";
import type { DashboardSnapshot, RiskLimits, WhatsappStatus } from "../types";

type Key = keyof RiskLimits;
interface LimitField {
  key: Key;
  label: string;
  unit: string;
  max?: number;
  zeroOk?: boolean;
  whole?: boolean;
}

/** Ranges match RiskLimits in backend/app/models/schemas.py. */
const GROUPS: { title: string; fields: LimitField[] }[] = [
  {
    title: "How much can be at risk",
    fields: [
      { key: "max_position_size_usd", label: "Largest position", unit: "$" },
      { key: "max_daily_loss_usd", label: "Most you can lose in a day", unit: "$" },
      { key: "max_portfolio_exposure_pct", label: "Most money in trades", unit: "%", max: 100 },
      { key: "max_open_positions", label: "Open positions at once", unit: "", whole: true },
      { key: "max_trades_per_day", label: "Trades per day", unit: "", whole: true },
    ],
  },
  {
    title: "When a trade closes",
    fields: [
      { key: "stop_loss_pct", label: "Stop-loss", unit: "%", max: 50 },
      { key: "take_profit_pct", label: "Take-profit", unit: "%", max: 200 },
    ],
  },
  {
    title: "Which trades are allowed",
    fields: [
      { key: "min_confidence", label: "Lowest AI confidence", unit: "%", max: 100, zeroOk: true },
      { key: "min_liquidity_usd", label: "Lowest market liquidity", unit: "$", zeroOk: true },
      { key: "max_slippage_bps", label: "Highest slippage", unit: "bps", max: 5000, whole: true },
      { key: "max_gas_usd", label: "Highest fee or gas", unit: "$" },
    ],
  },
];
const FIELDS = GROUPS.flatMap((g) => g.fields);

function check(field: LimitField, raw: string): string {
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(n)) return "Enter a number";
  if (field.zeroOk ? n < 0 : n <= 0) return field.zeroOk ? "Can't be below 0" : "Must be more than 0";
  if (field.max !== undefined && n > field.max) return `Can't be more than ${field.max.toLocaleString()}`;
  if (field.whole && !Number.isInteger(n)) return "Use a whole number";
  return "";
}

function RiskForm({
  limits,
  busy,
  onSave,
}: {
  limits: RiskLimits;
  busy: boolean;
  onSave: (limits: RiskLimits) => Promise<boolean>;
}) {
  // Only edited fields live here, so the 8-second refresh never overwrites typing.
  const [edits, setEdits] = useState<Partial<Record<Key, string>>>({});
  const valueOf = (key: Key) => edits[key] ?? String(limits[key]);
  const changed = FIELDS.filter((f) => valueOf(f.key) !== String(limits[f.key]));
  const invalid = FIELDS.some((f) => check(f, valueOf(f.key)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (invalid || changed.length === 0) return;
    const next = { ...limits };
    for (const f of FIELDS) next[f.key] = Number(valueOf(f.key));
    if (await onSave(next)) setEdits({});
  }

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <div className="panel-head">
        <h2>Risk limits</h2>
      </div>
      <div className="panel-body">
        {GROUPS.map((group) => (
          <fieldset key={group.title}>
            <legend>{group.title}</legend>
            {group.fields.map((f) => {
              const error = check(f, valueOf(f.key));
              const isChanged = changed.includes(f);
              return (
                <div className="limit" key={f.key}>
                  <label htmlFor={f.key}>
                    {f.label}
                    {isChanged && !error && <span className="was">was {limits[f.key].toLocaleString()}</span>}
                    {error && (
                      <span className="field-error" id={`${f.key}-error`}>
                        {error}
                      </span>
                    )}
                  </label>
                  <div className="unit-input">
                    {f.unit === "$" && <span aria-hidden="true">$</span>}
                    <input
                      id={f.key}
                      inputMode={f.whole ? "numeric" : "decimal"}
                      value={valueOf(f.key)}
                      disabled={busy}
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? `${f.key}-error` : undefined}
                      onChange={(e) => setEdits((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    />
                    {f.unit && f.unit !== "$" && <span aria-hidden="true">{f.unit}</span>}
                  </div>
                </div>
              );
            })}
          </fieldset>
        ))}
      </div>
      {changed.length > 0 && (
        <div className="save-bar">
          <span>
            {changed.length === 1 ? "1 unsaved change" : `${changed.length} unsaved changes`}
          </span>
          <div className="btn-group">
            <button type="button" className="btn" disabled={busy} onClick={() => setEdits({})}>
              Discard
            </button>
            <button className="btn btn-primary" disabled={busy || invalid}>
              Save limits
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

export function Settings({
  data,
  whatsapp,
  busy,
  onMode,
  onSaveRisk,
  onTogglePair,
  onWhatsappTest,
}: {
  data: DashboardSnapshot;
  whatsapp: WhatsappStatus | null;
  busy: boolean;
  onMode: (mode: Mode) => void;
  onSaveRisk: (limits: RiskLimits) => Promise<boolean>;
  onTogglePair: (symbol: string, enabled: boolean) => void;
  onWhatsappTest: () => void;
}) {
  const { bot, connections } = data;
  const waState = !whatsapp
    ? "UNKNOWN"
    : !whatsapp.enabled
      ? "OFF"
      : whatsapp.configured
        ? "CONFIGURED"
        : "NEEDS_API_KEY";

  return (
    <>
      <PageHeader title="Settings" hint="Changes apply from the next trading cycle." />
      <div className="columns even">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2 id="mode-title">Trading mode</h2>
            </div>
            <div className="panel-body modes" role="radiogroup" aria-labelledby="mode-title">
              {(Object.keys(MODES) as Mode[]).map((id) => (
                <label key={id} className={bot.mode === id ? "mode selected" : "mode"}>
                  <input
                    type="radio"
                    name="mode"
                    checked={bot.mode === id}
                    disabled={busy}
                    onChange={() => onMode(id)}
                  />
                  <span>
                    <strong>{MODES[id].label}</strong>
                    <span className="muted">{MODES[id].detail}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>
          <RiskForm limits={bot.risk_limits} busy={busy} onSave={onSaveRisk} />
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Markets to trade</h2>
            </div>
            <ul className="rows">
              {bot.pairs.map((p) => (
                <li key={p.symbol}>
                  <label className="setting-row">
                    <span>
                      <strong>{marketName(p.symbol)}</strong>
                      <span className="muted">{p.symbol}</span>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      className="switch"
                      checked={p.enabled}
                      disabled={busy}
                      onChange={(e) => onTogglePair(p.symbol, e.target.checked)}
                    />
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Connections</h2>
            </div>
            <ul className="rows">
              {(
                [
                  ["Exchange", connections.dex],
                  ["OpenAI", connections.openai],
                  ["Database", connections.database],
                ] as const
              ).map(([name, value]) => (
                <li key={name} className="setting-row">
                  <strong>{name}</strong>
                  <Status value={value} />
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>WhatsApp alerts</h2>
              <Status value={waState} />
            </div>
            <div className="panel-body">
              {waState === "CONFIGURED" ? (
                <p>
                  Alerts go to <span className="num">{whatsapp?.to || "no number set"}</span> through{" "}
                  {whatsapp?.provider}.
                </p>
              ) : (
                <p>
                  To turn alerts on, set <code>WHATSAPP_ENABLED=true</code>, <code>WHATSAPP_TO</code> and your
                  provider key in <code>.env</code>, then restart the API.
                </p>
              )}
              <button className="btn" disabled={busy || waState !== "CONFIGURED"} onClick={onWhatsappTest}>
                Send test message
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

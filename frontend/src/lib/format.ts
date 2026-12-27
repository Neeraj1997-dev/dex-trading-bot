import type { DashboardSnapshot } from "../types";

export type Tone = "ok" | "warn" | "bad" | "neutral";

export function money(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

/** Money with an explicit sign, so gains and losses never rely on colour alone. */
export function signedMoney(n: number): string {
  return n > 0 ? `+${money(n)}` : money(n);
}

export function signedPct(n: number): string {
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
}

export function price(n: number): string {
  const digits = Math.abs(n) >= 10 ? 2 : 4;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function compact(n: number): string {
  return n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
}

export function pnlClass(n: number): string {
  return n > 0 ? "up" : n < 0 ? "down" : "";
}

/** The API can send UTC times without a zone; read those as UTC, not local time. */
export function parseTime(value: string): Date {
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`);
}

export function dateTime(value: string): string {
  return parseTime(value).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ago(value: string | Date): string {
  const then = typeof value === "string" ? parseTime(value) : value;
  const s = Math.max(0, Math.round((Date.now() - then.getTime()) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const MARKET_NAMES: Record<string, string> = {
  XAUTUSD: "Gold",
  BTCUSD: "Bitcoin",
  ETHUSD: "Ethereum",
};

export function marketName(symbol: string): string {
  return MARKET_NAMES[symbol] ?? symbol;
}

/** RISK_REJECTED -> Risk rejected */
export function humanize(value: string): string {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function statusTone(value: string): Tone {
  switch (value.toUpperCase()) {
    case "CONNECTED":
    case "CONFIGURED":
    case "RUNNING":
    case "FILLED":
    case "EXECUTED":
    case "DONE":
    case "LIVE":
      return "ok";
    case "KILL_SWITCH":
    case "DISCONNECTED":
    case "FAILED":
    case "ERROR":
    case "BLOCKED":
      return "bad";
    case "PAUSED":
    case "STARTING":
    case "PENDING_APPROVAL":
    case "DEGRADED":
    case "STALE":
    case "PARTIAL":
    case "NEEDS_API_KEY":
      return "warn";
    default:
      return "neutral";
  }
}

export const MODES = {
  PAPER: {
    label: "Paper",
    detail: "Trades automatically with simulated fills, as long as DELTA_LIVE_TRADING is off on the server.",
  },
  MANUAL_APPROVAL: {
    label: "Manual approval",
    detail: "Every trade that passes the risk checks waits for you to approve it.",
  },
  AUTO: {
    label: "Auto",
    detail: "Trades that pass the risk checks are placed without asking you.",
  },
} as const;

export type Mode = keyof typeof MODES;

export function modeLabel(mode: string): string {
  return MODES[mode as Mode]?.label ?? humanize(mode);
}

export function isRunning(data: DashboardSnapshot): boolean {
  return data.bot.status === "RUNNING" || data.bot.status === "STARTING";
}

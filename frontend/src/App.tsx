import { useCallback, useEffect, useRef, useState } from "react";
import { api, SessionExpiredError } from "./api/client";
import { ConfirmDialog, Status } from "./components/ui";
import { ago, humanize, isRunning, marketName, modeLabel, money, type Mode } from "./lib/format";
import { ChatPanel } from "./pages/Chat";
import { Login } from "./pages/Login";
import { Markets } from "./pages/Markets";
import { Overview } from "./pages/Overview";
import { Positions } from "./pages/Positions";
import { History, Orders } from "./pages/Records";
import { Settings } from "./pages/Settings";
import { Signals } from "./pages/Signals";
import type { DashboardSnapshot, Signal, Tab, WhatsappStatus } from "./types";

const REFRESH_MS = 8000;

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "signals", label: "Signals" },
  { id: "positions", label: "Positions" },
  { id: "orders", label: "Orders" },
  { id: "history", label: "History" },
  { id: "markets", label: "Markets" },
  { id: "chat", label: "Chat" },
  { id: "settings", label: "Settings" },
];
const MOBILE_TABS: Tab[] = ["overview", "signals", "positions", "chat"];

function tabFromHash(): Tab {
  const id = window.location.hash.slice(1);
  return TABS.find((t) => t.id === id)?.id ?? "overview";
}

type Theme = "light" | "dark";

function initialTheme(): Theme {
  const saved = localStorage.getItem("dex_theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

type Dialog = { kind: "kill" } | { kind: "stop" } | { kind: "pause" } | { kind: "auto" } | { kind: "approve"; signal: Signal };

export default function App() {
  const [authed, setAuthed] = useState(api.isAuthed());
  const [loginNotice, setLoginNotice] = useState("");
  const [data, setData] = useState<DashboardSnapshot | null>(null);
  const [whatsapp, setWhatsapp] = useState<WhatsappStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [moreOpen, setMoreOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const requestId = useRef(0);

  const signOut = useCallback((notice = "") => {
    requestId.current += 1; // ignore any reply still on its way
    api.logout();
    setAuthed(false);
    setData(null);
    setWhatsapp(null);
    setDialog(null);
    setToast(null);
    setLoadError("");
    setLoginNotice(notice);
  }, []);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const snap = await api.dashboard();
      if (id !== requestId.current) return; // a newer request has started
      setData(snap);
      setLoadError("");
      setUpdatedAt(new Date());
    } catch (err) {
      if (id !== requestId.current) return;
      if (err instanceof SessionExpiredError) signOut(err.message);
      else setLoadError(err instanceof Error ? err.message : "Couldn't load the dashboard");
    }
  }, [signOut]);

  useEffect(() => {
    if (!authed) return;
    void refresh();
    api.whatsappStatus().then(setWhatsapp, () => undefined); // optional
    const id = setInterval(() => {
      if (!document.hidden) void refresh();
    }, REFRESH_MS);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [authed, refresh]);

  useEffect(() => {
    const onHash = () => {
      setTab(tabFromHash());
      setMoreOpen(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.bad ? 9000 : 4000);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  /** Runs an action, reports the outcome, and reloads. Resolves to true on success. */
  async function run<T>(action: () => Promise<T>, done: string | ((result: T) => string)): Promise<boolean> {
    setBusy(true);
    try {
      const result = await action();
      setToast({ text: typeof done === "string" ? done : done(result), bad: false });
      await refresh();
      return true;
    } catch (err) {
      if (err instanceof SessionExpiredError) signOut(err.message);
      else {
        setToast({ text: err instanceof Error ? err.message : "That didn't work", bad: true });
        await refresh();
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!authed) {
    return (
      <Login
        notice={loginNotice}
        onDone={() => {
          setLoginNotice("");
          setAuthed(true);
        }}
      />
    );
  }

  if (!data) {
    return (
      <main className="loading">
        {loadError ? (
          <>
            <h1>The dashboard didn't load</h1>
            <p role="alert">{loadError}</p>
            <div className="btn-group">
              <button className="btn" onClick={() => signOut()}>
                Sign out
              </button>
              <button className="btn btn-primary" onClick={() => void refresh()}>
                Try again
              </button>
            </div>
          </>
        ) : (
          <p role="status">Loading your dashboard…</p>
        )}
      </main>
    );
  }

  const { bot, positions, signals, connections } = data;
  const pending = signals.filter((s) => s.status === "PENDING_APPROVAL").length;
  const running = isRunning(data);
  // The engine only checks stop-loss and take-profit during a full cycle.
  const exitsUnwatched = positions.length > 0 && (!running || bot.circuit_breaker_open);
  const counts: Partial<Record<Tab, number>> = {
    signals: pending,
    positions: positions.length,
  };

  const setMode = (mode: Mode) => {
    if (mode === bot.mode) return;
    if (mode === "AUTO") setDialog({ kind: "auto" });
    else void run(() => api.setMode(mode), `Mode changed to ${modeLabel(mode)}`);
  };
  const decide = (signal: Signal, approve: boolean) => {
    if (approve) setDialog({ kind: "approve", signal });
    else void run(() => api.approveSignal(signal.id, false), `${marketName(signal.symbol)} trade rejected`);
  };
  const stop = () => run(() => api.control("STOP"), "Bot stopped");
  const pause = () => run(() => api.control("PAUSE"), "Bot paused");
  const reset = () =>
    run(() => api.control("RESET_KILL_SWITCH"), "Safety stop cleared. Start the bot when you're ready.");

  const themeButton = (
    <button
      type="button"
      className="btn btn-quiet"
      onClick={() => {
        const next = theme === "dark" ? "light" : "dark";
        localStorage.setItem("dex_theme", next);
        setTheme(next);
      }}
    >
      {theme === "dark" ? "Light theme" : "Dark theme"}
    </button>
  );

  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => {
        e.preventDefault();
        document.getElementById("main")?.focus();
      }}>
        Skip to content
      </a>

      <header className="topbar">
        <span className="brand">Delta Trading Console</span>
        <div className="bot-state">
          <Status value={bot.status} label={bot.status === "KILL_SWITCH" ? "Kill switch on" : undefined} />
          <a href="#settings" title="Change trading mode">
            {modeLabel(bot.mode)} mode
          </a>
        </div>
        <div className="controls">
          {bot.kill_switch ? (
            <button className="btn" disabled={busy} onClick={() => void reset()}>
              Reset kill switch
            </button>
          ) : running ? (
            <>
              <button
                className="btn"
                disabled={busy}
                onClick={() => (positions.length ? setDialog({ kind: "pause" }) : void pause())}
              >
                Pause
              </button>
              <button
                className="btn"
                disabled={busy}
                onClick={() => (positions.length ? setDialog({ kind: "stop" }) : void stop())}
              >
                Stop
              </button>
            </>
          ) : bot.status === "PAUSED" ? (
            <>
              <button className="btn" disabled={busy} onClick={() => void stop()}>
                Stop
              </button>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void run(() => api.control("RESUME"), "Bot resumed")}
              >
                Resume
              </button>
            </>
          ) : (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void run(() => api.control("START"), "Bot started")}
            >
              Start bot
            </button>
          )}
          {!bot.kill_switch && (
            <button className="btn btn-danger" onClick={() => setDialog({ kind: "kill" })}>
              Kill switch
            </button>
          )}
        </div>
      </header>

      <nav className={`nav ${moreOpen ? "more-open" : ""}`} aria-label="Main">
        <ul>
          {TABS.map((t) => (
            <li key={t.id} className={MOBILE_TABS.includes(t.id) ? "" : "in-more"}>
              <a
                href={`#${t.id}`}
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => setMoreOpen(false)}
              >
                {t.label}
                {Boolean(counts[t.id]) && (
                  <span className={`count num ${t.id === "signals" ? "attention" : ""}`}>
                    {counts[t.id]}
                    {t.id === "signals" && <span className="sr-only"> waiting for approval</span>}
                  </span>
                )}
              </a>
            </li>
          ))}
          <li className="more-toggle">
            <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
              More
            </button>
          </li>
        </ul>
        <div className="nav-foot">
          {themeButton}
          <button type="button" className="btn btn-quiet" onClick={() => signOut()}>
            Sign out
          </button>
          <p className="muted">
            {updatedAt && (
              <>
                Updated{" "}
                {updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </>
            )}
          </p>
        </div>
      </nav>

      <main id="main" className="main" tabIndex={-1}>
        <div className="notices">
          {loadError && (
            <div className="notice bad" role="alert">
              <div>
                <strong>These numbers may be out of date.</strong> {loadError}
                {updatedAt && ` Last updated ${ago(updatedAt)}.`}
              </div>
              <button className="btn btn-sm" onClick={() => void refresh()}>
                Try again
              </button>
            </div>
          )}
          {exitsUnwatched && (
            <div className="notice bad" role="alert">
              <div>
                <strong>
                  {positions.length === 1
                    ? "The bot isn't watching your open position."
                    : `The bot isn't watching your ${positions.length} open positions.`}
                </strong>{" "}
                Stop-loss and take-profit only work while the bot is running normally.
              </div>
            </div>
          )}
          {bot.circuit_breaker_open && (
            <div className="notice warn" role="alert">
              <div>
                <strong>Trading stopped automatically.</strong>{" "}
                {bot.circuit_breaker_reason || "The bot saw unusual conditions."} Resetting also stops the bot, so
                start it again afterwards.
              </div>
              <button className="btn btn-sm" disabled={busy} onClick={() => void reset()}>
                Reset
              </button>
            </div>
          )}
          {connections.dex !== "CONNECTED" && (
            <div className="notice warn">
              <div>
                <strong>Exchange {humanize(connections.dex).toLowerCase()}.</strong> Prices may be old and orders may
                fail.
              </div>
            </div>
          )}
        </div>

        {tab === "overview" && (
          <Overview
            data={data}
            busy={busy}
            decideLocked={busy || bot.kill_switch}
            onDecide={decide}
            onNavigate={(id) => {
              window.location.hash = id;
            }}
            onRunCycle={() =>
              void run(api.runCycle, (r) =>
                r?.skipped
                  ? `Cycle skipped: ${humanize(r.reason ?? "not running").toLowerCase()}`
                  : `Cycle finished: ${r?.signals_created ?? 0} new signals, ${r?.executed ?? 0} trades`
              )
            }
          />
        )}
        {tab === "signals" && <Signals signals={signals} busy={busy || bot.kill_switch} onDecide={decide} />}
        {tab === "positions" && <Positions positions={positions} />}
        {tab === "orders" && <Orders orders={data.orders} />}
        {tab === "history" && <History trades={data.trade_history} />}
        {tab === "markets" && <Markets data={data} />}
        {tab === "chat" && <ChatPanel />}
        {tab === "settings" && (
          <Settings
            data={data}
            whatsapp={whatsapp}
            busy={busy}
            onMode={setMode}
            onSaveRisk={(limits) => run(() => api.updateRisk(limits), "Risk limits saved")}
            onTogglePair={(symbol, enabled) =>
              void run(
                () => api.togglePair(symbol, enabled),
                `${marketName(symbol)} trading turned ${enabled ? "on" : "off"}`
              )
            }
            onWhatsappTest={() => void run(api.whatsappTest, "Test message sent")}
          />
        )}
      </main>

      <div className="toast-area" role="status">
        {toast && (
          <div className={`toast ${toast.bad ? "bad" : ""}`}>
            <span>{toast.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}>
              ✕
            </button>
          </div>
        )}
      </div>

      {dialog?.kind === "kill" && (
        <ConfirmDialog
          title="Turn on the kill switch?"
          confirmLabel="Turn on kill switch"
          danger
          onClose={() => setDialog(null)}
          onConfirm={() => void run(() => api.control("KILL_SWITCH"), "Kill switch is on")}
        >
          <p>This blocks all new trades straight away.</p>
          {positions.length > 0 && (
            <p>
              <strong>
                It does not close your {positions.length === 1 ? "open position" : `${positions.length} open positions`}
                .
              </strong>{" "}
              Stop-loss and take-profit will also stop working until you start the bot again.
            </p>
          )}
        </ConfirmDialog>
      )}
      {(dialog?.kind === "stop" || dialog?.kind === "pause") && (
        <ConfirmDialog
          title={dialog.kind === "stop" ? "Stop the bot?" : "Pause the bot?"}
          confirmLabel={dialog.kind === "stop" ? "Stop bot" : "Pause bot"}
          danger
          onClose={() => setDialog(null)}
          onConfirm={() => void (dialog.kind === "stop" ? stop() : pause())}
        >
          <p>
            You have {positions.length === 1 ? "1 open position" : `${positions.length} open positions`}. Until the bot
            runs again, stop-loss and take-profit won't close {positions.length === 1 ? "it" : "them"}.
          </p>
        </ConfirmDialog>
      )}
      {dialog?.kind === "auto" && (
        <ConfirmDialog
          title="Switch to Auto mode?"
          confirmLabel="Switch to Auto"
          danger
          onClose={() => setDialog(null)}
          onConfirm={() => void run(() => api.setMode("AUTO"), "Mode changed to Auto")}
        >
          <p>The bot will place trades that pass the risk checks without asking you.</p>
          <p>
            If live trading is turned on for the server, these are real orders of up to{" "}
            <strong className="num">{money(bot.risk_limits.max_position_size_usd)}</strong> each.
          </p>
        </ConfirmDialog>
      )}
      {dialog?.kind === "approve" && (
        <ConfirmDialog
          title={`${humanize(dialog.signal.decision)} ${marketName(dialog.signal.symbol)}?`}
          confirmLabel="Approve trade"
          onClose={() => setDialog(null)}
          onConfirm={() =>
            void run(
              () => api.approveSignal(dialog.signal.id, true),
              `${marketName(dialog.signal.symbol)} trade approved. Check Orders for the fill.`
            )
          }
        >
          <p>
            The bot checks the risk limits again, then places an order of up to{" "}
            <strong className="num">{money(bot.risk_limits.max_position_size_usd)}</strong> at the current market
            price. The signal was created {ago(dialog.signal.created_at)}.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

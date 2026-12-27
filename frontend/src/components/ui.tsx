import { useEffect, useRef, type ReactNode } from "react";
import { humanize, price, statusTone, type Tone } from "../lib/format";

export function Status({ value, label, tone }: { value: string; label?: string; tone?: Tone }) {
  return <span className={`status ${tone ?? statusTone(value)}`}>{label ?? humanize(value)}</span>;
}

export function PageHeader({ title, hint }: { title: string; hint: string }) {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      <p>{hint}</p>
    </header>
  );
}

export function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{hint}</p>
    </div>
  );
}

export function Meter({ label, used, limit, text }: { label: string; used: number; limit: number; text: string }) {
  const pct = limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  const tone = pct >= 100 ? "bad" : pct >= 75 ? "warn" : "neutral";
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <span className="num">{text}</span>
      </div>
      <div
        className="meter-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={text}
      >
        <div className={`meter-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Where the price sits between the stop-loss (always left) and take-profit
 * (always right). Works for longs and shorts because it scales from stop to target.
 */
export function PriceTrack({
  stop,
  target,
  entry,
  current,
  bare,
}: {
  stop: number;
  target: number;
  entry: number;
  current?: number;
  /** Leave out the price labels, for tables that already list them. */
  bare?: boolean;
}) {
  const span = target - stop;
  const at = (n: number) => (span === 0 ? 50 : Math.min(100, Math.max(0, ((n - stop) / span) * 100)));
  const entryAt = at(entry);
  const nowAt = current === undefined ? undefined : at(current);
  const winning = nowAt !== undefined && nowAt >= entryAt;
  const summary =
    `Stop-loss ${price(stop)}, entry ${price(entry)}, ` +
    (current === undefined ? "" : `now ${price(current)}, `) +
    `take-profit ${price(target)}`;

  return (
    <div className="track" role="img" aria-label={summary}>
      <div className="track-line">
        {nowAt !== undefined && (
          <span
            className={`track-move ${winning ? "up" : "down"}`}
            style={{ left: `${Math.min(entryAt, nowAt)}%`, width: `${Math.abs(nowAt - entryAt)}%` }}
          />
        )}
        <span className="track-entry" style={{ left: `${entryAt}%` }} />
        {nowAt !== undefined && (
          <span className={`track-now ${winning ? "up" : "down"}`} style={{ left: `${nowAt}%` }} />
        )}
      </div>
      {!bare && (
        <div className="track-labels">
          <span>
            Stop <b>{price(stop)}</b>
          </span>
          <span className="track-entry-label" style={{ left: `clamp(32%, ${entryAt}%, 68%)` }}>
            Entry <b>{price(entry)}</b>
          </span>
          <span>
            Target <b>{price(target)}</b>
          </span>
        </div>
      )}
    </div>
  );
}

/** Native dialog: focus is trapped and Escape closes it. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (node && !node.open) node.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <h2 id="dialog-title">{title}</h2>
        {children}
        <div className="dialog-actions">
          <button type="button" className="btn" autoFocus onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

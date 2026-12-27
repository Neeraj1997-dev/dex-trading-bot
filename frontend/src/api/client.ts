import type { Candle, CandleRange, ChatMessage, DashboardSnapshot, RiskLimits, WhatsappStatus } from "../types";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8080/api/v1";

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("dex_token");
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export class SessionExpiredError extends Error {}

/** FastAPI sends a string for our own errors and a list for validation errors. */
function errorText(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    const text = detail.map((d) => d?.msg).filter(Boolean).join(". ");
    if (text) return text;
  }
  return fallback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...authHeaders(), ...(init?.headers || {}) },
    });
  } catch {
    throw new Error("Can't reach the trading API. Check that it is running.");
  }
  if (res.status === 401) {
    if (path === "/auth/login") throw new Error("Wrong email or password");
    localStorage.removeItem("dex_token");
    throw new SessionExpiredError("Your session expired. Sign in again.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(errorText(body.detail, res.statusText || `Request failed (${res.status})`));
  }
  return res.json() as Promise<T>;
}

export const api = {
  async login(email: string, password: string) {
    const data = await request<{ access_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem("dex_token", data.access_token);
    return data;
  },
  logout() {
    localStorage.removeItem("dex_token");
  },
  isAuthed() {
    return Boolean(localStorage.getItem("dex_token"));
  },
  dashboard: () => request<DashboardSnapshot>("/dashboard"),
  control: (action: string) =>
    request("/bot/control", { method: "POST", body: JSON.stringify({ action }) }),
  setMode: (mode: string) =>
    request("/bot/mode", { method: "PUT", body: JSON.stringify({ mode }) }),
  updateRisk: (limits: RiskLimits) =>
    request("/bot/risk", { method: "PUT", body: JSON.stringify({ limits }) }),
  togglePair: (symbol: string, enabled: boolean) =>
    request("/bot/pairs", {
      method: "PUT",
      body: JSON.stringify({ symbol, enabled }),
    }),
  runCycle: () =>
    request<{ skipped?: boolean; reason?: string; executed?: number; signals_created?: number }>("/bot/cycle", { method: "POST" }),
  candles: (symbol: string, range: CandleRange) =>
    request<Candle[]>(`/markets/${encodeURIComponent(symbol)}/candles?range=${range}`),
  chatHistory: () => request<{ messages: ChatMessage[] }>("/chat"),
  chatSend: (message: string) =>
    request<{ messages: ChatMessage[] }>("/chat", {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  approveSignal: (id: string, approve: boolean) =>
    request(`/signals/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ approve }),
    }),
  whatsappStatus: () => request<WhatsappStatus>("/notifications/whatsapp"),
  whatsappTest: () =>
    request<{ success: boolean; to: string }>("/notifications/whatsapp/test", {
      method: "POST",
    }),
};

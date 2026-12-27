import { FormEvent, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { PageHeader } from "../components/ui";
import type { ChatMessage } from "../types";

const PROMPTS = ["Gold price", "Bitcoin and Ethereum", "Portfolio", "Open positions"];

export function ChatPanel() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .chatHistory()
      .then((thread) => {
        if (!cancelled) setMessages(thread.messages);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    setDraft("");
    try {
      const thread = await api.chatSend(message);
      setMessages(thread.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat failed");
      setDraft(message);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <>
      <PageHeader title="Chat" hint="Ask about prices, positions and the bot. Chat can't place orders." />
      <section className="panel chat">
        <div className="chat-log" ref={logRef} role="log" aria-label="Messages" tabIndex={0}>
          {messages.length === 0 && (
            <div className="chat-empty">
              Ask for a price or how your portfolio is doing, or pick a question below.
            </div>
          )}
          {messages.map((message) => (
            <div key={message.id} className={`chat-bubble ${message.role}`}>
              <div className="chat-role">{message.role === "user" ? "You" : "Bot"}</div>
              <p>{message.content}</p>
            </div>
          ))}
          {busy && <div className="chat-bubble assistant">Looking that up…</div>}
        </div>
        {error && (
          <div className="notice bad" role="alert">
            {error}
          </div>
        )}
        <div className="chat-prompts">
          {PROMPTS.map((prompt) => (
            <button key={prompt} type="button" className="btn btn-sm" disabled={busy} onClick={() => void send(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
        <form className="chat-composer" onSubmit={onSubmit}>
          <input
            aria-label="Message"
            value={draft}
            placeholder="Ask about gold, BTC, or ETH"
            onChange={(event) => setDraft(event.target.value)}
            disabled={busy}
          />
          <button className="btn btn-primary" type="submit" disabled={busy || !draft.trim()}>
            Send
          </button>
        </form>
      </section>
    </>
  );
}

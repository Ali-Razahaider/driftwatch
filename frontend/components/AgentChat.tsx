"use client";

import { ArrowUp, Check, Globe, Loader2, X } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cx } from "./ui";

type Step = { id: string; tool: string; label: string; status: "running" | "ok" | "error"; summary?: string };
type Source = { title: string; url: string };
export type ChatMsg = { role: "user" | "assistant"; content: string; steps?: Step[]; sources?: Source[]; pending?: boolean };

export type AgentHandle = { ask: (text: string, findingId?: number) => void };

function hostname(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

export function useAgentChat(scanId?: string) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const convId = useRef<string | null>(null);

  const send = useCallback(
    async (text: string, findingId?: number) => {
      const q = text.trim();
      if (!q || busy) return;
      setBusy(true);
      setMessages((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "", steps: [], sources: [], pending: true }]);
      const patch = (fn: (m: ChatMsg) => ChatMsg) => setMessages((all) => all.map((m, i) => (i === all.length - 1 ? fn(m) : m)));
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: q, conversation_id: convId.current, scan_id: scanId ?? null, finding_id: findingId ?? null }),
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.detail || `Request failed (${res.status})`);
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n\n")) >= 0) {
            const block = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            const ev = /^event: (.*)$/m.exec(block)?.[1];
            const data = /^data: (.*)$/m.exec(block)?.[1];
            if (!ev || !data) continue;
            const d = JSON.parse(data);
            if (ev === "meta") convId.current = d.conversation_id;
            else if (ev === "step") patch((m) => ({ ...m, steps: [...(m.steps || []), { id: d.id, tool: d.tool, label: d.label, status: "running" }] }));
            else if (ev === "step_done")
              patch((m) => ({ ...m, steps: (m.steps || []).map((s) => (s.id === d.id ? { ...s, status: d.ok ? "ok" : "error", summary: d.summary } : s)) }));
            else if (ev === "delta") patch((m) => ({ ...m, content: m.content + d.text }));
            else if (ev === "sources") patch((m) => ({ ...m, sources: d.sources }));
            else if (ev === "error") patch((m) => ({ ...m, content: m.content || d.message }));
          }
        }
      } catch (e) {
        patch((m) => ({ ...m, content: e instanceof Error ? e.message : "Something went wrong." }));
      } finally {
        patch((m) => ({ ...m, pending: false }));
        setBusy(false);
      }
    },
    [busy, scanId],
  );
  return { messages, busy, send };
}

export function Message({ m }: { m: ChatMsg }) {
  if (m.role === "user")
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-[18px] rounded-br-md bg-ink px-3.5 py-2 text-[14px] whitespace-pre-wrap text-white">{m.content}</div>
      </div>
    );
  return (
    <div>
      {(m.steps?.length ?? 0) > 0 && (
        <ol className="mb-2.5 space-y-1">
          {m.steps!.map((s) => (
            <li key={s.id} className="flex items-start gap-2 text-[13px] text-ink-2">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                {s.status === "running" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-3" />
                ) : s.status === "ok" ? (
                  <Check className="h-3.5 w-3.5 text-green" />
                ) : (
                  <X className="h-3.5 w-3.5 text-red" />
                )}
              </span>
              <span className="min-w-0 break-words">
                {s.label}
                {s.summary && <span className="text-ink-3"> · {s.summary}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {m.content ? (
        <div className="md text-[14px] leading-relaxed">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}>
            {m.content}
          </ReactMarkdown>
        </div>
      ) : (
        m.pending && (
          <div className="flex items-center gap-2 text-[13px] text-ink-3">
            <span className="pulse-dot h-2 w-2 rounded-full bg-fuse" /> Thinking…
          </div>
        )
      )}
      {(m.sources?.length ?? 0) > 0 && !m.pending && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {m.sources!
            .filter((s, i, all) => all.findIndex((o) => hostname(o.url) === hostname(s.url)) === i)
            .slice(0, 6)
            .map((s) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-[12rem] items-center gap-1 truncate rounded-full bg-bg px-2.5 py-1 text-[11.5px] text-ink-2 ring-1 ring-line hover:text-ink"
              >
                <Globe className="h-3 w-3 shrink-0" aria-hidden />
                <span className="truncate">{hostname(s.url)}</span>
              </a>
            ))}
        </div>
      )}
    </div>
  );
}

/** The agent, docked beside a report. Findings call `ask()` through the ref. */
export const AgentPanel = forwardRef<AgentHandle, { scanId: string; intro: string; suggestions: string[] }>(function AgentPanel(
  { scanId, intro, suggestions },
  ref,
) {
  const { messages, busy, send } = useAgentChat(scanId);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({ ask: (text, findingId) => send(text, findingId) }), [send]);
  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[24px] bg-panel shadow-[0_0_0_1px_var(--color-line),0_24px_48px_-32px_rgba(15,20,25,.35)]">
      <div className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink">
          <span className="h-2 w-2 rounded-full bg-fuse" />
        </span>
        <div>
          <p className="text-sm font-semibold leading-tight">Defuse agent</p>
          <p className="text-[12px] text-ink-3">Explains findings and writes fixes</p>
        </div>
      </div>
      <div ref={boxRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <div className="md text-[14px] leading-relaxed text-ink-2">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{intro}</ReactMarkdown>
        </div>
        {messages.length === 0 && (
          <div className="flex flex-col items-start gap-1.5">
            {suggestions.map((q) => (
              <button
                key={q}
                onClick={() => send(q)}
                className="rounded-full bg-bg px-3 py-1.5 text-left text-[13px] text-ink-2 ring-1 ring-line hover:text-ink hover:ring-ink-3"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <Message key={i} m={m} />
        ))}
        <div ref={endRef} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
          setInput("");
        }}
        className="flex items-end gap-2 border-t border-line p-3"
      >
        <label htmlFor="agent-input" className="sr-only">
          Ask the agent
        </label>
        <textarea
          id="agent-input"
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
              setInput("");
            }
          }}
          placeholder="Ask about any finding…"
          className="max-h-32 min-h-[2.4rem] flex-1 resize-none bg-transparent px-2 py-2 text-[14px] outline-none placeholder:text-ink-3 focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send"
          className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white", busy || !input.trim() ? "bg-line text-ink-3" : "bg-fuse")}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
});

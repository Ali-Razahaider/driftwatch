"use client";

import { ArrowUp, Check, Globe, Loader2, MessageSquarePlus, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cx } from "@/components/ui";
import { api } from "@/lib/api";

type Step = { id: string; tool: string; label: string; status: "running" | "ok" | "error"; summary?: string; ms?: number };
type Source = { title: string; url: string };
type Msg = { role: "user" | "assistant"; content: string; steps?: Step[]; sources?: Source[]; pending?: boolean };
type Conv = { id: string; title: string; created_at: string };

const SUGGESTIONS = [
  "Which OpenAI models shut down in the next 90 days?",
  "Is lodash 4.17.15 safe to use?",
  "Scan vercel/ai and tell me what will break",
  "What changed in the latest Anthropic API release notes?",
];

export default function CopilotPage() {
  return (
    <Suspense>
      <Copilot />
    </Suspense>
  );
}

function Copilot() {
  const params = useSearchParams();
  const scanId = params.get("scan");
  const initialQ = params.get("q");
  const [convs, setConvs] = useState<Conv[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const loadConvs = useCallback(() => {
    api<Conv[]>("/api/chat/conversations").then(setConvs).catch(() => {});
  }, []);
  useEffect(loadConvs, [loadConvs]);
  const askedRef = useRef(false);
  useEffect(() => {
    if (initialQ && !askedRef.current) {
      askedRef.current = true;
      send(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  async function openConv(id: string) {
    if (busy) return;
    const c = await api<{ id: string; messages: Msg[] }>(`/api/chat/conversations/${id}`);
    setConvId(c.id);
    setMessages(c.messages);
  }

  function newChat() {
    if (busy) return;
    setConvId(null);
    setMessages([]);
    inputRef.current?.focus();
  }

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { role: "user", content: q }, { role: "assistant", content: "", steps: [], sources: [], pending: true }]);
    const patch = (fn: (m: Msg) => Msg) => setMessages((all) => all.map((m, i) => (i === all.length - 1 ? fn(m) : m)));
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q, conversation_id: convId, scan_id: convId ? null : scanId }),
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
          if (ev === "meta") setConvId(d.conversation_id);
          else if (ev === "step") patch((m) => ({ ...m, steps: [...(m.steps || []), { id: d.id, tool: d.tool, label: d.label, status: "running" }] }));
          else if (ev === "step_done")
            patch((m) => ({ ...m, steps: (m.steps || []).map((s) => (s.id === d.id ? { ...s, status: d.ok ? "ok" : "error", summary: d.summary, ms: d.ms } : s)) }));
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
      loadConvs();
      inputRef.current?.focus();
    }
  }

  return (
    <div className="mx-auto grid h-[calc(100dvh-3.5rem)] max-w-6xl grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)]">
      {/* history */}
      <aside className="hidden flex-col border-r border-line py-4 pr-3 pl-4 md:flex">
        <button onClick={newChat} className="flex items-center gap-2 rounded-full bg-panel px-4 py-2 text-sm ring-1 ring-line font-semibold hover:border-ink-3">
          <MessageSquarePlus className="h-4 w-4" /> New chat
        </button>
        <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto">
          {convs.length === 0 && <p className="px-2 text-sm text-ink-3">Your conversations appear here.</p>}
          {convs.map((c) => (
            <button
              key={c.id}
              onClick={() => openConv(c.id)}
              className={cx("block w-full truncate rounded-md px-2.5 py-1.5 text-left text-sm", c.id === convId ? "bg-panel font-medium text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-ink-2 hover:bg-line-2")}
            >
              {c.title}
            </button>
          ))}
        </nav>
      </aside>

      {/* conversation */}
      <section className="flex min-h-0 flex-col">
        <div className="flex-1 overflow-y-auto px-4 sm:px-8">
          <div className="mx-auto max-w-3xl py-8">
            {messages.length === 0 ? (
              <EmptyState scanId={scanId} onPick={send} />
            ) : (
              <div className="space-y-8">
                {messages.map((m, i) => (
                  <MessageView key={i} m={m} />
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>
        <div className="border-t border-line bg-bg px-4 py-3 sm:px-8">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-[22px] bg-panel p-2 shadow-[0_0_0_1px_var(--color-line),0_12px_32px_-18px_rgba(15,20,25,.3)] focus-within:shadow-[0_0_0_2px_var(--color-ink)]"
          >
            <label htmlFor="ask" className="sr-only">
              Ask Copilot
            </label>
            <textarea
              id="ask"
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder="Ask about a model, a package, a repo, or anything on the web…"
              className="max-h-40 min-h-[2.5rem] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-ink-3 focus-visible:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-fuse text-white disabled:bg-line disabled:text-ink-3"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
            </button>
          </form>
          <p className="mx-auto mt-1.5 max-w-3xl text-xs text-ink-3">Copilot searches the live web with Olostep and cites its sources. Check important facts.</p>
        </div>
      </section>
    </div>
  );
}

function EmptyState({ scanId, onPick }: { scanId: string | null; onPick: (q: string) => void }) {
  const picks = scanId ? ["What should I fix first?", "Explain the most urgent finding", "Find the migration guide for the retired models"] : SUGGESTIONS;
  return (
    <div className="pt-6 sm:pt-12">
      <h1 className="display text-[2.6rem] font-semibold sm:text-[3.2rem]">Ask Copilot</h1>
      <p className="mt-2 max-w-xl text-ink-2">
        {scanId ? (
          <>
            You&apos;re asking about <Link href={`/scan/${scanId}`} className="text-blue hover:underline">this scan report</Link>. Copilot can read it, look up the
            vendor notices and find fixes.
          </>
        ) : (
          "An agent for your stack. It searches the web, reads changelogs and docs, checks packages for vulnerabilities, and scans repos, then answers with sources."
        )}
      </p>
      <div className="mt-8 grid gap-2 sm:grid-cols-2">
        {picks.map((q) => (
          <button key={q} onClick={() => onPick(q)} className="rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)] px-4 py-3 text-left text-[15px] text-ink-2 hover:border-ink-3 hover:text-ink">
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

function MessageView({ m }: { m: Msg }) {
  if (m.role === "user")
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-[20px] rounded-br-md bg-ink px-4 py-2.5 text-[15px] whitespace-pre-wrap text-white">{m.content}</div>
      </div>
    );
  return (
    <div>
      {(m.steps?.length ?? 0) > 0 && (
        <ol className="mb-3 space-y-1.5">
          {m.steps!.map((s) => (
            <li key={s.id} className="flex items-start gap-2 text-sm text-ink-2">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                {s.status === "running" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-3" />
                ) : s.status === "ok" ? (
                  <Check className="h-3.5 w-3.5 text-green" />
                ) : (
                  <X className="h-3.5 w-3.5 text-red" />
                )}
              </span>
              <span className="min-w-0">
                <span className="break-words">{s.label}</span>
                {s.summary && <span className="text-ink-3"> · {s.summary}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {m.content ? (
        <div className="md text-[15px] leading-relaxed">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}>
            {m.content}
          </ReactMarkdown>
        </div>
      ) : (
        m.pending && (
          <div className="flex items-center gap-2 text-sm text-ink-3">
            <span className="pulse-dot h-2 w-2 rounded-full bg-ink-3" /> Thinking…
          </div>
        )
      )}
      {(m.sources?.length ?? 0) > 0 && !m.pending && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {m.sources!.filter((s, i, all) => all.findIndex((o) => hostname(o.url) === hostname(s.url)) === i).slice(0, 8).map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex max-w-[16rem] items-center gap-1 truncate rounded-md border border-line bg-panel px-2 py-1 text-xs text-ink-2 hover:border-ink-3 hover:text-ink"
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

function hostname(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
}

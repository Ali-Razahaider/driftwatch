"use client";

import { Check, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ScanEvent } from "@/lib/api";
import { cx } from "./ui";

export const AGENTS = [
  { key: "Fetcher", label: "Fetcher", desc: "Downloads the repo snapshot" },
  { key: "Inventory", label: "Inventory", desc: "Reads lockfiles" },
  { key: "Breaks", label: "Breaks", desc: "Matches retirements to your code" },
  { key: "Advisories", label: "Advisories", desc: "Checks OSV, CISA and EPSS" },
  { key: "Analyst", label: "Analyst", desc: "Reads advisories for the vulnerable functions" },
  { key: "Reach", label: "Reach", desc: "Checks what your code imports and calls" },
  { key: "Verdict", label: "Verdict", desc: "Grades the repo" },
];

/** Live scan events over SSE (replays history, resumes after reconnects). */
export function useScanEvents(scanId: string, enabled: boolean, onEnd: () => void) {
  const [events, setEvents] = useState<ScanEvent[]>([]);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource(`/api/scans/${scanId}/events`);
    es.addEventListener("progress", (e) => {
      const ev = JSON.parse((e as MessageEvent).data) as ScanEvent;
      setEvents((prev) => (prev.some((p) => p.id === ev.id) ? prev : [...prev, ev]));
    });
    es.addEventListener("end", () => {
      es.close();
      endRef.current();
    });
    return () => es.close();
  }, [scanId, enabled]);
  return events;
}

export function AgentDesk({ events, failed }: { events: ScanEvent[]; failed?: boolean }) {
  const seen = new Set(events.map((e) => e.agent));
  const lastAgent = events.at(-1)?.agent;
  const doneAgents = new Set<string>();
  let reachedLast = false;
  for (const a of [...AGENTS].reverse()) {
    if (seen.has(a.key)) reachedLast = true;
    if (reachedLast && a.key !== lastAgent) doneAgents.add(a.key);
  }
  const feedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = feedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <ol className="rounded-2xl bg-panel p-2 shadow-[0_0_0_1px_var(--color-line)]">
        {AGENTS.map((a) => {
          const isDone = doneAgents.has(a.key) || (a.key === "Verdict" && seen.has("Verdict"));
          const isActive = !isDone && a.key === lastAgent && !failed;
          const errored = failed && a.key === lastAgent;
          return (
            <li key={a.key} className={cx("flex items-start gap-3 rounded-xl px-3 py-2.5", isActive && "bg-fuse-tint")}>
              <span
                className={cx(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                  isDone && "border-green bg-green text-white",
                  isActive && "border-fuse text-fuse",
                  errored && "border-red bg-red text-white",
                  !isDone && !isActive && !errored && "border-line",
                )}
              >
                {isDone ? <Check className="h-3 w-3" /> : errored ? <X className="h-3 w-3" /> : isActive ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              </span>
              <span className="min-w-0">
                <span className={cx("block text-sm font-semibold", !isDone && !isActive && "text-ink-3")}>{a.label}</span>
                <span className="block text-xs text-ink-3">{a.desc}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div ref={feedRef} className="max-h-[440px] min-h-[280px] overflow-y-auto rounded-2xl bg-stage p-5 font-mono text-[13px] leading-relaxed ring-1 ring-stage-line">
        {events.length === 0 && (
          <div className="flex items-center gap-2 text-[#8b93a1]">
            <span className="pulse-dot h-2 w-2 rounded-full bg-fuse" /> Waiting for a worker…
          </div>
        )}
        {events.map((e) => (
          <div key={e.id} className="feed-line flex gap-3 py-0.5">
            <span className="w-[5.5rem] shrink-0 text-[#6f7886]">{e.agent}</span>
            <span className={cx(e.level === "error" ? "text-[#ff6b5e]" : e.level === "warn" ? "text-[#ffb08a]" : e.level === "success" ? "text-[#8fd3a8]" : "text-[#d5dae1]")}>
              {e.message}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

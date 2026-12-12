"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ScanEvent } from "@/lib/api";
import type { GlyphName } from "@/lib/content";
import { Glyph } from "../landing/Glyph";
import { cx } from "../ui";

/** Events from scans made before the agents were named map onto the Watch. */
const ALIAS: Record<string, string> = {
  Fetcher: "Scout", Inventory: "Scout", Breaks: "Warden", Contracts: "Warden",
  Advisories: "Tracer", Analyst: "Tracer", Reach: "Tracer", Verdict: "Marshal",
};
export const agentOf = (e: ScanEvent) => ALIAS[e.agent] ?? e.agent;

const STATIONS: { name: string; glyph: GlyphName; job: string }[] = [
  { name: "Herald", glyph: "herald", job: "Vendor rules" },
  { name: "Scout", glyph: "scout", job: "Maps the stack" },
  { name: "Warden", glyph: "warden", job: "What will break" },
  { name: "Tracer", glyph: "tracer", job: "What's exploitable" },
  { name: "Marshal", glyph: "marshal", job: "Ranks it all" },
];
const ORDER = STATIONS.map((s) => s.name);

function num(events: ScanEvent[], re: RegExp): number | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const m = re.exec(events[i].message);
    if (m) return Number(m[1].replace(/,/g, ""));
  }
  return null;
}

function CountUp({ value }: { value: number | null }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (value === null) return;
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setShown(Math.round(start + (value - start) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{value === null ? "–" : shown.toLocaleString()}</>;
}

export function LiveScan({ repo, events, queued, ahead }: { repo: string; events: ScanEvent[]; queued: boolean; ahead?: number }) {
  const byAgent = new Map<string, ScanEvent[]>();
  for (const e of events) byAgent.set(agentOf(e), [...(byAgent.get(agentOf(e)) ?? []), e]);
  // Herald's rules are loaded before Scout starts; it's "done" once anyone is working.
  if (events.length) byAgent.set("Herald", [{ id: -1, agent: "Herald", level: "success", message: herald(events), ts: "" } as ScanEvent]);
  const reached = Math.max(-1, ...ORDER.map((n, i) => (byAgent.has(n) ? i : -1)));
  const finished = byAgent.has("Marshal");
  const warns = events.filter((e) => e.level === "warn" && ["Warden", "Tracer"].includes(agentOf(e))).length;
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  return (
    <div className="mx-auto max-w-5xl">
      <div>
        <p className="flex items-center gap-2 text-[14px] text-ink-2">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sweep opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-sweep" />
          </span>
          {queued ? (ahead ? `In line · ${ahead} scan${ahead === 1 ? "" : "s"} ahead of you` : "The Watch is getting ready…") : "The Watch is on it"}
        </p>
        <h1 className="display mt-3 text-[2.2rem] break-all sm:text-[3.2rem]">{repo}</h1>
      </div>

      <ol className="mt-10 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {STATIONS.map((s, i) => {
          const mine = byAgent.get(s.name) ?? [];
          const done = finished || i < reached;
          const active = !done && i === reached;
          const last = mine[mine.length - 1];
          const flagged = mine.filter((e) => e.level === "warn").length;
          return (
            <li
              key={s.name}
              className={cx(
                "relative flex min-h-[148px] flex-col overflow-hidden rounded-2xl p-4 transition-all duration-500",
                active ? "bg-stage text-white shadow-[0_18px_40px_-20px_rgba(15,23,36,.7)]" : done ? "bg-panel ring-1 ring-line" : "bg-bg ring-1 ring-line-2",
              )}
            >
              {active && <span className="scan-sheen absolute inset-0" />}
              <span className="relative flex items-center justify-between">
                <span className={cx("grid h-9 w-9 place-items-center rounded-full", active ? "bg-white/10 text-white" : done ? "bg-ink text-white" : "bg-line-2 text-ink-3")}>
                  <Glyph name={s.glyph} className="h-5 w-5" />
                </span>
                {done ? (
                  <Check className="h-4 w-4 text-safe" />
                ) : active ? (
                  <span className="pulse-dot h-2 w-2 rounded-full bg-sweep" />
                ) : null}
              </span>
              <span className={cx("relative mt-3 font-semibold", !done && !active && "text-ink-3")}>{s.name}</span>
              <span className={cx("relative text-[12.5px]", active ? "text-[#8d99ad]" : "text-ink-3")}>{s.job}</span>
              {last && (
                <span key={last.id} className={cx("feed-line relative mt-2 line-clamp-2 text-[12px] leading-snug", active ? "text-[#c9d2e0]" : "text-ink-2")}>
                  {last.message}
                </span>
              )}
              {flagged > 0 && (
                <span className="relative mt-auto pt-2 text-[12px] font-semibold text-orange">
                  {flagged} flagged
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line sm:grid-cols-4">
        {(
          [
            ["Files read", num(events, /Read ([\d,]+) files/)],
            ["Packages", num(events, /with ([\d,]+) packages/)],
            ["LLM calls checked", num(events, /Checked ([\d,]+) LLM call/)],
            ["Flagged so far", warns],
          ] as const
        ).map(([label, v]) => (
          <div key={label} className="bg-panel px-5 py-4">
            <dd className={cx("display text-[2rem] tabular-nums", label === "Flagged so far" && (v ?? 0) > 0 && "text-orange")}>
              <CountUp value={v} />
            </dd>
            <dt className="text-[13px] text-ink-2">{label}</dt>
          </div>
        ))}
      </dl>

      <div ref={logRef} className="mt-6 max-h-72 overflow-y-auto rounded-2xl bg-stage p-5 font-mono text-[12.5px] leading-relaxed ring-1 ring-stage-line">
        {events.length === 0 && <p className="text-[#7f8b99]">Waiting for a free worker…</p>}
        {events.map((e) => (
          <div key={e.id} className="feed-line grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3">
            <span className="text-sweep">{agentOf(e).toLowerCase()}</span>
            <span className={e.level === "warn" ? "text-[#ffc27a]" : e.level === "success" ? "text-[#7ee0c3]" : e.level === "error" ? "text-[#ff8f8f]" : "text-[#d8dee6]"}>
              {e.message}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function herald(events: ScanEvent[]): string {
  const ret = num(events, /against ([\d,]+) retirements/);
  const rules = num(events, /against ([\d,]+) vendor rules/);
  if (ret || rules) return `${ret ? `${ret.toLocaleString()} retirements` : ""}${ret && rules ? ", " : ""}${rules ? `${rules} parameter rules` : ""} loaded, all quote-verified`;
  return "Vendor rules loaded, quote-verified";
}

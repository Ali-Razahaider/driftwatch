"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ScanEvent } from "@/lib/api";
import { cx } from "../ui";

const STEPS = [
  ["Fetcher", "Read repo"],
  ["Inventory", "Lockfiles"],
  ["Breaks", "Retirements"],
  ["Advisories", "Advisories"],
  ["Analyst", "Analyst"],
  ["Reach", "Reachability"],
  ["Verdict", "Verdict"],
] as const;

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
  return <>{value === null ? "—" : shown.toLocaleString()}</>;
}

export function LiveScan({ repo, events, queued, ahead }: { repo: string; events: ScanEvent[]; queued: boolean; ahead?: number }) {
  const seen = new Set(events.map((e) => e.agent));
  const lastIdx = Math.max(-1, ...STEPS.map(([k], i) => (seen.has(k) ? i : -1)));
  const pct = queued ? 2 : Math.max(6, ((lastIdx + 0.5) / STEPS.length) * 100);
  const found = events.filter((e) => e.level === "warn" && (e.agent === "Breaks" || e.agent === "Reach")).length;
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="text-center">
        <p className="inline-flex items-center gap-2 text-sm text-ink-3">
          <span className="pulse-dot h-2 w-2 rounded-full bg-fuse" />
          {queued ? (ahead ? `In line · ${ahead} ahead of you` : "Starting…") : "Scanning"}
        </p>
        <h1 className="display mt-3 text-[2.2rem] font-semibold break-all sm:text-[3rem]">{repo}</h1>
      </div>

      {/* progress track */}
      <div className="mt-10">
        <div className="relative h-1.5 rounded-full bg-line">
          <div className="absolute inset-y-0 left-0 rounded-full bg-fuse transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <ol className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] sm:text-[12.5px]">
          {STEPS.map(([k, label], i) => {
            const done = i < lastIdx || (k === "Verdict" && seen.has("Verdict"));
            const active = i === lastIdx && !done;
            return (
              <li key={k} className={cx("flex flex-col items-center gap-1.5", done ? "text-ink" : active ? "font-semibold text-fuse" : "text-ink-3")}>
                <span
                  className={cx(
                    "flex h-5 w-5 items-center justify-center rounded-full border transition-colors duration-300",
                    done ? "border-ink bg-ink text-white" : active ? "border-fuse bg-fuse-tint" : "border-line bg-panel",
                  )}
                >
                  {done ? <Check className="h-3 w-3" /> : active ? <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-fuse" /> : null}
                </span>
                <span className="hidden sm:block">{label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* live counters */}
      <dl className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Files read", num(events, /Read ([\d,]+) files/)],
          ["Packages", num(events, /with ([\d,]+) packages/)],
          ["Retirements checked", num(events, /against ([\d,]+) retirements/)],
          ["Issues so far", found],
        ].map(([label, v]) => (
          <div key={label as string} className="rounded-2xl bg-panel px-4 py-4 shadow-[0_0_0_1px_var(--color-line)]">
            <dd className={cx("display text-3xl font-semibold tabular-nums", label === "Issues so far" && (v as number) > 0 && "text-fuse")}>
              <CountUp value={v as number | null} />
            </dd>
            <dt className="mt-1 text-[13px] text-ink-2">{label}</dt>
          </div>
        ))}
      </dl>

      {/* log */}
      <div ref={logRef} className="mt-6 max-h-64 overflow-y-auto rounded-2xl bg-stage p-5 font-mono text-[12.5px] leading-relaxed ring-1 ring-stage-line">
        {events.length === 0 && <p className="text-[#7f8b99]">Waiting for a worker…</p>}
        {events.map((e) => (
          <div key={e.id} className="feed-line flex gap-3">
            <span className="w-[5.5rem] shrink-0 text-[#56616d]">{e.agent}</span>
            <span className={e.level === "warn" ? "text-[#ffb08a]" : e.level === "success" ? "text-[#8fd3a8]" : e.level === "error" ? "text-[#ff8f8f]" : "text-[#d8dee6]"}>
              {e.message}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

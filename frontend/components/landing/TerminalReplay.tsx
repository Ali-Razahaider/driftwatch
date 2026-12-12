"use client";

import { useEffect, useState } from "react";
import { reducedMotion, useInView } from "./useInView";

// A real scan of khoj-ai/khoj (commit ae229ca), replayed from its event log.
const LINES: [string, string, "info" | "warn" | "ok"][] = [
  ["Fetcher", "Downloading khoj-ai/khoj from GitHub", "info"],
  ["Fetcher", "Read 607 files at commit ae229ca", "ok"],
  ["Inventory", "Found 5 lockfiles with 1,572 packages (PyPI, npm)", "ok"],
  ["Breaks", "Checking code and config against 566 retirements from 12 vendors", "info"],
  ["Breaks", "Gemini retired gemini-2.5-flash and silently routes it to another model — .github/workflows/run_evals.yml:46", "warn"],
  ["Breaks", "computer-use-preview was shut down by OpenAI on Jul 23, 2026 — operator/operator_agent_openai.py:208", "warn"],
  ["Contracts", "Checking 8 LLM calls against 20 vendor rules", "info"],
  ["Contracts", "temperature is rejected once anthropic is upgraded to 2.0 (you run 0.75.0) — anthropic/utils.py:114", "warn"],
  ["Contracts", "max_tokens fails the moment a reasoning model is configured — operator/grounding_agent_uitars.py:152", "warn"],
  ["Advisories", "76 vulnerable package versions; checking CISA KEV and EPSS", "info"],
  ["Analyst", "GHSA-xgw8-8ccx-rmqh (aiohttp): vulnerable surface is Request.post", "info"],
  ["Reach", "9 called by your code, 5 imported, 62 not reachable from your code", "ok"],
  ["Verdict", "3 retired models in use · 1 silently rerouted · 2 calls that break on upgrade", "warn"],
];

export function TerminalReplay() {
  const { ref, seen } = useInView<HTMLDivElement>();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (reducedMotion()) {
      setN(LINES.length);
      return;
    }
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= LINES.length) clearInterval(t);
    }, 420);
    return () => clearInterval(t);
  }, [seen]);

  return (
    <div ref={ref} className="overflow-hidden rounded-[22px] bg-stage ring-1 ring-stage-line">
      <div className="flex items-center gap-2 border-b border-stage-line px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#3a4450]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#3a4450]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#3a4450]" />
        <span className="ml-3 font-mono text-[12px] text-[#7f8b99]">scan khoj-ai/khoj</span>
        <span className="ml-auto font-mono text-[12px] text-[#56616d]">{n >= LINES.length ? "done" : "running…"}</span>
      </div>
      <div className="min-h-[360px] space-y-1 p-5 font-mono text-[12.5px] leading-relaxed">
        {LINES.slice(0, n).map(([agent, msg, lvl], i) => (
          <div key={i} className="feed-line flex gap-3">
            <span className="w-[5.75rem] shrink-0 text-[#56616d]">{agent}</span>
            <span className={lvl === "warn" ? "text-[#ffb08a]" : lvl === "ok" ? "text-[#8fd3a8]" : "text-[#d8dee6]"}>{msg}</span>
          </div>
        ))}
        {n < LINES.length && seen && <span className="inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-[#d8dee6]" />}
      </div>
    </div>
  );
}

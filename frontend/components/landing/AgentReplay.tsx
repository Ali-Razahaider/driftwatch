"use client";

import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { reducedMotion, useInView } from "./useInView";

// A real conversation with the Defuse agent about google-gemini/gemini-cli, replayed.
const QUESTION = "When does chained_e2e.yml actually run, and what breaks because it uses gemini-3-pro-preview?";
const STEPS = [
  ["Opening scan report", "7 time bombs already went off"],
  ["Reading .github/workflows/chained_e2e.yml", "lines 1–200 of 406"],
  ["Searching the code for “gemini-3-pro-preview”", "40 matches in 28 files"],
  ["Reading .github/workflows/chained_e2e.yml", "lines 330–370"],
];

export function AgentReplay() {
  const { ref, seen } = useInView<HTMLDivElement>();
  const [phase, setPhase] = useState(0); // 0 nothing, 1 question, 2..5 steps, 6 answer
  useEffect(() => {
    if (!seen) return;
    if (reducedMotion()) {
      setPhase(6);
      return;
    }
    const timers = [300, 1100, 1900, 2700, 3500, 4400].map((ms, i) => setTimeout(() => setPhase(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [seen]);

  return (
    <div ref={ref} className="overflow-hidden rounded-[22px] bg-panel shadow-[0_0_0_1px_var(--color-line),0_30px_60px_-40px_rgba(15,20,25,.45)]">
      <div className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink">
          <span className="h-2 w-2 rounded-full bg-fuse" />
        </span>
        <p className="text-sm font-semibold">Defuse agent</p>
        <span className="ml-auto font-mono text-[11.5px] text-ink-3">google-gemini/gemini-cli @ 2ecf9dc</span>
      </div>
      <div className="min-h-[430px] space-y-4 p-5 text-[14px]">
        {phase >= 1 && (
          <div className="feed-line flex justify-end">
            <div className="max-w-[88%] rounded-[18px] rounded-br-md bg-ink px-3.5 py-2 text-white">{QUESTION}</div>
          </div>
        )}
        {phase >= 2 && (
          <ol className="space-y-1.5">
            {STEPS.slice(0, Math.min(STEPS.length, phase - 1)).map(([label, summary], i) => {
              const running = phase - 2 === i && phase < 6;
              return (
                <li key={i} className="feed-line flex items-start gap-2 text-[13px] text-ink-2">
                  {running ? <Loader2 className="mt-0.5 h-3.5 w-3.5 animate-spin text-ink-3" /> : <Check className="mt-0.5 h-3.5 w-3.5 text-green" />}
                  <span>
                    {label}
                    {!running && <span className="text-ink-3"> · {summary}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {phase >= 6 && (
          <div className="feed-line space-y-3 leading-relaxed">
            <p>
              It runs on every push to <code className="rounded bg-line-2 px-1 font-mono text-[12.5px]">main</code>, in the merge queue, after the
              “Trigger E2E” workflow, and on manual dispatch (lines 3–18).
            </p>
            <p>
              Line 345 sets <code className="rounded bg-line-2 px-1 font-mono text-[12.5px]">GEMINI_MODEL: &apos;gemini-3-pro-preview&apos;</code> for the
              step <b>“Run Evals (Required to pass)”</b>. Google shut that model down on <b>9 Mar 2026</b>, so the step gets a 404 and the required job
              fails, blocking merges whenever prompt files change.
            </p>
            <pre className="overflow-x-auto rounded-xl bg-stage px-4 py-3 font-mono text-[12px] leading-relaxed text-[#e6e9ee]">
              <span className="text-[#ff8f8f]">-          GEMINI_MODEL: &apos;gemini-3-pro-preview&apos;</span>
              {"\n"}
              <span className="text-[#8fd3a8]">+          GEMINI_MODEL: &apos;gemini-3.1-pro-preview&apos;</span>
            </pre>
            <p className="text-ink-2">The same retired ID appears in 27 other files. Want one patch for all of them?</p>
          </div>
        )}
      </div>
    </div>
  );
}

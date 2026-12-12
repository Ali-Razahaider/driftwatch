"use client";

import { useEffect, useState } from "react";
import { cx } from "../ui";
import { reducedMotion, useInView } from "./useInView";

type Note = { tone: "violet" | "red" | "amber"; state: string; text: string };

// Every annotation is a verified vendor rule in the dataset.
const LINES: { code: React.ReactNode; mark?: { text: string; note: Note }; after?: string }[] = [
  { code: <><K>resp</K> = client.chat.completions.<F>create</F>(</> },
  {
    code: <>    model=</>,
    mark: { text: '"gpt-4o-2024-08-06"', note: { tone: "violet", state: "Retiring", text: "OpenAI shuts it down on 14 Jan 2027" } },
  },
  {
    code: <>    </>,
    mark: { text: "max_tokens=800", note: { tone: "red", state: "Rejected", text: "GPT-5 and o-series return 400. Use max_completion_tokens" } },
  },
  { code: <>    messages=messages,</> },
  { code: <>)</> },
  { code: <> </> },
  { code: <><K>reply</K> = genai.models.<F>generate_content</F>(</> },
  { code: <>    model=<S>&quot;gemini-3.8-flash&quot;</S>,</> },
  {
    code: <>    config={"{"}</>,
    mark: { text: '"temperature": 0.2', note: { tone: "amber", state: "Ignored", text: "Gemini 3.6+ ignores it, with no error" } },
    after: "},",
  },
  { code: <>)</> },
];

const TONE = {
  violet: "border-violet/40 bg-violet/10 text-[#c9bcff]",
  red: "border-red/40 bg-red/10 text-[#ffb4ac]",
  amber: "border-amber/40 bg-amber/10 text-[#ffd98a]",
};
const DOT = { violet: "bg-[#a48dff]", red: "bg-[#ff7b6e]", amber: "bg-amber" };

function K({ children }: { children: React.ReactNode }) {
  return <span className="text-[#e6e8eb]">{children}</span>;
}
function F({ children }: { children: React.ReactNode }) {
  return <span className="text-[#8ab4ff]">{children}</span>;
}
function S({ children }: { children: React.ReactNode }) {
  return <span className="text-[#b7e3a1]">{children}</span>;
}

export function RequestInspector({ stacked = false }: { stacked?: boolean }) {
  const marked = LINES.map((l, i) => (l.mark ? i : -1)).filter((i) => i >= 0);
  const [step, setStep] = useState(0);
  const { ref, seen } = useInView<HTMLDivElement>(0.4);
  useEffect(() => {
    if (!seen) return;
    if (reducedMotion()) {
      setStep(marked.length + 1);
      return;
    }
    const t = [700, 1500, 2300, 3100].map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => t.forEach(clearTimeout);
  }, [marked.length, seen]);

  return (
    <div ref={ref} className="overflow-hidden rounded-[26px] bg-stage p-1.5 shadow-[0_50px_100px_-50px_rgba(12,13,15,.75)] ring-1 ring-black/5">
      <div className="rounded-[21px] bg-stage-2 ring-1 ring-stage-line">
        <div className="flex items-center justify-between border-b border-stage-line px-5 py-3">
          <span className="font-mono text-[12px] text-[#80848c]">app/llm.py</span>
          <span className="flex items-center gap-2 font-mono text-[12px] text-[#80848c]">
            <span className={cx("h-1.5 w-1.5 rounded-full", step > marked.length ? "bg-[#ff7b6e]" : "pulse-dot bg-mark")} />
            {step > marked.length ? "3 problems in 2 calls" : "checking calls…"}
          </span>
        </div>
        <div className="py-4 font-mono text-[12.5px] leading-[30px] sm:text-[13.5px]">
          {LINES.map((l, i) => {
            const n = marked.indexOf(i);
            const on = n >= 0 && step > n;
            return (
              <div key={i} className={cx("grid grid-cols-[2.75rem_minmax(0,1fr)]", !stacked && "md:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,19rem)]")}>
                <span className="pr-3 text-right text-[#4b4f56] select-none">{i + 1}</span>
                <span className="overflow-x-auto pr-4 whitespace-pre text-[#c9ccd1]">
                  {l.code}
                  {l.mark && (
                    <span className={cx("mark-sweep px-0.5", l.mark.note.tone, on && "on")}>
                      <span className={cx(on ? "text-white" : "text-[#c9ccd1]")}>{l.mark.text}</span>
                    </span>
                  )}
                  {l.mark && <span>{l.after ?? ","}</span>}
                </span>
                {l.mark ? (
                  <span
                    className={cx(
                      "col-start-2 mx-2 mb-1 flex items-center gap-2 self-center rounded-lg border px-2.5 py-1 font-sans text-[12px] leading-snug transition-all duration-700",
                      !stacked && "md:col-start-auto md:mx-0 md:mr-4 md:mb-0",
                      TONE[l.mark.note.tone],
                      on ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0",
                    )}
                    style={{ transitionTimingFunction: "var(--ease-out)" }}
                  >
                    <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", DOT[l.mark.note.tone])} />
                    <span>
                      <b className="font-semibold">{l.mark.note.state}</b> · {l.mark.note.text}
                    </span>
                  </span>
                ) : (
                  <span className={cx("hidden", !stacked && "md:block")} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

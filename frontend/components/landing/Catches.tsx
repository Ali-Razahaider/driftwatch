"use client";

import { useEffect, useState } from "react";
import { cx } from "../ui";
import { reducedMotion, useInView } from "./useInView";

const ITEMS: { what: string; kind: "break" | "exploit"; detail: string }[] = [
  { what: "Retired models", kind: "break", detail: "claude-3-haiku-20240307 returns 404 since 20 Apr 2026" },
  { what: "Rejected parameters", kind: "break", detail: "max_tokens on GPT-5 and o-series: 400 on every call" },
  { what: "Silently ignored settings", kind: "break", detail: "temperature on Gemini 3.6+: accepted, does nothing" },
  { what: "Exploited vulnerabilities", kind: "exploit", detail: "litellm 1.83.7: CVE-2026-59822 is on CISA's list" },
  { what: "Reachable vulnerable code", kind: "exploit", detail: "your code calls the function the advisory names" },
  { what: "End-of-life runtimes", kind: "break", detail: "Node.js 20: no security fixes since 30 Apr 2026" },
];

/** One line lit at a time: a quick, scannable list of everything the Watch catches. */
export function Catches() {
  const { ref, seen } = useInView<HTMLDivElement>(0.3);
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (!seen || hold || reducedMotion()) return;
    const t = setInterval(() => setI((x) => (x + 1) % ITEMS.length), 2200);
    return () => clearInterval(t);
  }, [seen, hold]);
  return (
    <div ref={ref} className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]" onMouseLeave={() => setHold(false)}>
      <ul>
        {ITEMS.map((it, k) => (
          <li key={it.what}>
            <button
              onMouseEnter={() => {
                setI(k);
                setHold(true);
              }}
              onFocus={() => {
                setI(k);
                setHold(true);
              }}
              className={cx(
                "display block w-full py-1 text-left text-[2rem] leading-tight transition-all duration-500 sm:text-[3rem]",
                k === i ? (it.kind === "break" ? "text-orange" : "text-red") : "text-ink/15 hover:text-ink/40",
              )}
              style={{ transitionTimingFunction: "var(--ease-out)", transform: k === i ? "translateX(12px)" : "none" }}
            >
              {it.what}
            </button>
          </li>
        ))}
      </ul>
      <div key={i} className="feed-line rounded-[20px] bg-stage p-6 text-white">
        <p className={cx("flex items-center gap-2 text-[13px] font-semibold", ITEMS[i].kind === "break" ? "text-signal" : "text-[#ff8b8e]")}>
          <span className={cx("h-2 w-2 rounded-full", ITEMS[i].kind === "break" ? "bg-signal" : "bg-breach")} />
          {ITEMS[i].kind === "break" ? "Will break" : "Can be exploited"}
        </p>
        <p className="mt-3 font-mono text-[14px] leading-relaxed text-[#d8dee6]">{ITEMS[i].detail}</p>
        <p className="mt-4 text-[13px] text-[#8d99ad]">{ITEMS[i].kind === "break" ? "Warden" : "Tracer"} flags it at the exact line, with the source.</p>
      </div>
    </div>
  );
}

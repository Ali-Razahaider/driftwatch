"use client";

import { cx } from "../ui";
import { useInView } from "./useInView";

// From a real scan of mem0ai/mem0 (Tracer's output).
const NODES = [
  { k: "Package", v: "litellm 1.83.7", note: "pinned in pyproject.toml", tone: "ink" },
  { k: "Advisory", v: "CVE-2026-59822", note: "on CISA's exploited-in-the-wild list", tone: "breach" },
  { k: "Your code", v: "mem0/llms/litellm.py:5", note: "imports it in production code", tone: "ink" },
  { k: "Fix", v: "litellm ≥ 1.96.2", note: "Mender writes the bump", tone: "safe" },
] as const;

/** Package → exploited advisory → your code → fix, drawn as the path an attacker would take. */
export function ReachPath() {
  const { ref, seen } = useInView<HTMLDivElement>(0.4);
  return (
    <div ref={ref} className="relative">
      <svg className="pointer-events-none absolute top-0 left-[19px] h-full w-2" preserveAspectRatio="none" viewBox="0 0 2 100" aria-hidden>
        <line x1="1" y1="4" x2="1" y2="96" stroke="var(--color-line)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <line x1="1" y1="4" x2="1" y2="96" stroke="var(--color-breach)" strokeWidth="2" pathLength={1} vectorEffect="non-scaling-stroke" className={cx("draw", seen && "in")} />
      </svg>
      <ol className="relative space-y-5">
        {NODES.map((n, i) => (
          <li
            key={n.k}
            className={cx("grid grid-cols-[40px_minmax(0,1fr)] items-start gap-3 transition-all duration-700", seen ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0")}
            style={{ transitionDelay: `${250 + i * 280}ms`, transitionTimingFunction: "var(--ease-out)" }}
          >
            <span
              className={cx(
                "mt-1 grid h-10 w-10 place-items-center rounded-full text-[12px] font-semibold ring-4 ring-panel",
                n.tone === "breach" ? "bg-breach text-white" : n.tone === "safe" ? "bg-safe text-white" : "bg-ink text-white",
              )}
            >
              {i + 1}
            </span>
            <span className="rounded-xl bg-bg px-4 py-3 ring-1 ring-line">
              <span className="block text-[12px] text-ink-3">{n.k}</span>
              <span className="mt-0.5 block font-mono text-[14px] break-all">{n.v}</span>
              <span className={cx("mt-0.5 block text-[13.5px]", n.tone === "breach" ? "font-medium text-red" : "text-ink-2")}>{n.note}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

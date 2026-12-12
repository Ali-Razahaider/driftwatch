"use client";

import { useState } from "react";
import { cx } from "../ui";
import { useInView } from "./useInView";

const STEPS = [
  { t: "Scan", d: "Paste a repo. Scout, Warden and Tracer read it at one commit and rank every risk in about a minute.", art: <ScanArt /> },
  { t: "Monitor", d: "Turn on the watch. Marshal re-checks daily, and within the hour of a new exploit or retirement. Alerts only on what's new.", art: <MonitorArt /> },
  { t: "Fix", d: "Mender opens your code, explains the impact with the vendor's words, and writes a patch that applies cleanly.", art: <FixArt /> },
];

export function Steps() {
  const { ref, seen } = useInView<HTMLDivElement>(0.3);
  return (
    <div ref={ref} className="grid gap-4 md:grid-cols-3">
      {STEPS.map((s, i) => (
        <div
          key={s.t}
          className={cx("flex flex-col rounded-[20px] bg-panel p-6 ring-1 ring-line transition-all duration-700", seen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0")}
          style={{ transitionDelay: `${i * 150}ms`, transitionTimingFunction: "var(--ease-out)" }}
        >
          <div className="grid h-40 place-items-center overflow-hidden rounded-xl bg-bg ring-1 ring-line-2">{s.art}</div>
          <p className="mt-6 flex items-baseline gap-3">
            <span className="font-mono text-[13px] text-ink-3">0{i + 1}</span>
            <span className="wide text-[22px] font-semibold tracking-tight">{s.t}</span>
          </p>
          <p className="mt-2 text-[15.5px] leading-relaxed text-ink-2">{s.d}</p>
        </div>
      ))}
    </div>
  );
}

function ScanArt() {
  return (
    <svg viewBox="0 0 220 130" className="h-full w-full" aria-hidden>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <g key={i}>
          <rect x={30 + (i % 3 === 0 ? 0 : 14)} y={18 + i * 14} width="7" height="7" rx="1.5" fill="#c4c9c0" />
          <rect x={44 + (i % 3 === 0 ? 0 : 14)} y={20 + i * 14} width={60 + ((i * 37) % 70)} height="3.5" rx="1.75" fill={i === 3 ? "#f2a51a" : i === 5 ? "#e5484d" : "#d9dcd4"} />
        </g>
      ))}
      <g className="scan-bar">
        <rect x="20" y="0" width="180" height="16" fill="#6e8bff" opacity="0.12" />
        <rect x="20" y="15" width="180" height="1.5" fill="#6e8bff" />
      </g>
    </svg>
  );
}

function MonitorArt() {
  return (
    <svg viewBox="0 0 220 130" className="h-full w-full" aria-hidden>
      <line x1="20" x2="200" y1="78" y2="78" stroke="#c4c9c0" strokeWidth="1.5" />
      <line x1="110" x2="110" y1="30" y2="104" stroke="#0f1724" strokeDasharray="2 3" />
      <circle cx="110" cy="78" r="5" fill="#0f1724" />
      <circle cx="110" cy="78" r="6" fill="#6e8bff" className="ping" />
      {[48, 72, 88].map((x) => (
        <circle key={x} cx={x} cy="78" r="3.5" fill="#e5484d" />
      ))}
      {[138, 158, 188].map((x) => (
        <rect key={x} x={x - 3.5} y="74.5" width="7" height="7" rx="1" transform={`rotate(45 ${x} 78)`} fill="#f2a51a" />
      ))}
      <g className="bell-ring" style={{ transformOrigin: "110px 30px" }}>
        <path d="M101 40v-7a9 9 0 0 1 18 0v7l2.5 3h-23z" fill="#0f1724" />
        <circle cx="110" cy="46.5" r="2.4" fill="#0f1724" />
      </g>
      <text x="110" y="120" textAnchor="middle" className="fill-[#4a5361] text-[10px]">
        within the hour
      </text>
    </svg>
  );
}

function FixArt() {
  return (
    <svg viewBox="0 0 220 130" className="h-full w-full font-mono" aria-hidden>
      <rect x="18" y="22" width="184" height="86" rx="8" fill="#0f1724" />
      <text x="30" y="48" className="fill-[#ff8b8e] text-[10.5px]">
        − max_tokens=800,
      </text>
      <g className="type-in">
        <text x="30" y="68" className="fill-[#7ee0c3] text-[10.5px]">
          + max_completion_tokens=800,
        </text>
      </g>
      <rect x="30" y="82" width="76" height="16" rx="8" fill="#0e8a74" className="type-in-late" />
      <text x="68" y="93.5" textAnchor="middle" className="fill-white text-[9.5px] type-in-late" style={{ fontFamily: "var(--font-ui)" }}>
        ✓ applies cleanly
      </text>
    </svg>
  );
}

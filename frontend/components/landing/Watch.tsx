"use client";

import { useEffect, useState } from "react";
import { AGENTS } from "@/lib/content";
import { BRAND } from "@/lib/brand";
import { cx } from "../ui";
import { Glyph } from "./Glyph";
import { reducedMotion, useInView } from "./useInView";

const C = 250;
const R = 176;
const pos = (i: number) => {
  const a = (-90 + i * 60) * (Math.PI / 180);
  return { x: C + R * Math.cos(a), y: C + R * Math.sin(a) };
};

/** The agent stack as a crew around your repos. Cycles through agents until the visitor picks one. */
export function Watch() {
  const { ref, seen } = useInView<HTMLDivElement>(0.3);
  const [active, setActive] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [motion, setMotion] = useState(false);
  useEffect(() => setMotion(!reducedMotion()), []);
  useEffect(() => {
    if (!seen || pinned || !motion) return;
    const t = setInterval(() => setActive((a) => (a + 1) % AGENTS.length), 3800);
    return () => clearInterval(t);
  }, [seen, pinned, motion]);
  const a = AGENTS[active];

  return (
    <div ref={ref} className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <svg viewBox="0 0 500 500" className="mx-auto w-full max-w-[520px]" role="img" aria-label={`${BRAND.stack}: six agents around your repos`}>
        <circle cx={C} cy={C} r={R} fill="none" stroke="#2a3850" strokeDasharray="2 6" />
        <circle cx={C} cy={C} r={R - 60} fill="none" stroke="#1f2a3d" />
        <g className="sweep-rot" style={{ transformOrigin: `${C}px ${C}px` }}>
          <path d={`M${C} ${C} L${C} ${C - R - 20} A${R + 20} ${R + 20} 0 0 1 ${C + (R + 20) * Math.sin(Math.PI / 4)} ${C - (R + 20) * Math.cos(Math.PI / 4)} Z`} fill="#6e8bff" opacity="0.07" />
        </g>
        {AGENTS.map((ag, i) => {
          const p = pos(i);
          const on = i === active;
          return (
            <g key={ag.name}>
              <line x1={p.x} y1={p.y} x2={C} y2={C} stroke={on ? "#6e8bff" : "#24324a"} strokeWidth={on ? 1.6 : 1} style={{ transition: "stroke 400ms" }} />
              {motion && (
                <circle r="2.6" fill={on ? "#f2a51a" : "#6e8bff"} opacity={on ? 1 : 0.6}>
                  <animateMotion dur={`${2.4 + (i % 3) * 0.5}s`} repeatCount="indefinite" path={`M${p.x} ${p.y} L${C} ${C}`} />
                </circle>
              )}
            </g>
          );
        })}
        <circle cx={C} cy={C} r="62" fill="#0f1724" stroke="#2a3850" />
        <text x={C} y={C - 4} textAnchor="middle" className="fill-white text-[15px] font-semibold">
          your repos
        </text>
        <text x={C} y={C + 16} textAnchor="middle" className="fill-[#8d99ad] font-mono text-[11px]">
          every commit
        </text>
        {AGENTS.map((ag, i) => {
          const p = pos(i);
          const on = i === active;
          return (
            <g
              key={ag.name}
              role="button"
              tabIndex={0}
              aria-label={`${ag.name}: ${ag.role}`}
              onClick={() => {
                setActive(i);
                setPinned(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  setActive(i);
                  setPinned(true);
                }
              }}
              className="cursor-pointer outline-none"
            >
              {on && <circle cx={p.x} cy={p.y} r="36" fill="none" stroke="#6e8bff" strokeOpacity="0.5" className={motion ? "ping" : undefined} />}
              <circle cx={p.x} cy={p.y} r="34" fill={on ? "#f3f4f0" : "#121b2c"} stroke={on ? "#f3f4f0" : "#2a3850"} style={{ transition: "fill 400ms" }} />
              <svg x={p.x - 13} y={p.y - 20} width="26" height="26" className={on ? "text-ink" : "text-[#c9d2e0]"}>
                <Glyph name={ag.glyph} className="h-[26px] w-[26px]" />
              </svg>
              <text x={p.x} y={p.y + 21} textAnchor="middle" className={cx("text-[11px] font-semibold", on ? "fill-[#0f1724]" : "fill-[#c9d2e0]")}>
                {ag.name}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="min-w-0">
        <div className="flex flex-wrap gap-1.5">
          {AGENTS.map((ag, i) => (
            <button
              key={ag.name}
              onClick={() => {
                setActive(i);
                setPinned(true);
              }}
              className={cx(
                "rounded-full px-3 py-1 text-[13px] font-medium transition-colors",
                i === active ? "bg-white text-ink" : "text-[#8d99ad] ring-1 ring-[#2a3850] hover:text-white",
              )}
            >
              {ag.name}
            </button>
          ))}
        </div>
        <div key={a.name} className="feed-line mt-8">
          <p className="text-[14px] font-medium text-sweep">{a.role}</p>
          <h3 className="display mt-2 text-[2.6rem] text-white">{a.name}</h3>
          <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-[#c9d2e0]">{a.does}</p>
          <div className="mt-7 max-w-lg overflow-hidden rounded-xl bg-[#0b1220] ring-1 ring-[#1f2a3d]">
            <p className="border-b border-[#1f2a3d] px-4 py-2 text-[12px] text-[#56657d]">from a real run</p>
            <p className="px-4 py-3 font-mono text-[13px] leading-relaxed text-[#d8dee6]">
              <span className="text-sweep">{a.name.toLowerCase()}</span> › {a.log}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

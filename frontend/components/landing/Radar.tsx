"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { daysAgo, useSignals, vendorName } from "./signals";
import { reducedMotion } from "./useInView";

const S = 640;
const C = S / 2;
const R = 290;
const PERIOD = 7000; // ms per revolution

type Blip = { id: string; label: string; sub: string; kind: "exploit" | "break"; a: number; r: number; url: string };

const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** The watch, live: a radar whose blips are real signals. Each one flares and names itself as the sweep passes. */
export function Radar() {
  const data = useSignals();
  const [angle, setAngle] = useState(0);
  const [still, setStill] = useState(false);
  const raf = useRef(0);

  useEffect(() => {
    if (reducedMotion()) {
      setStill(true);
      return;
    }
    const t0 = performance.now();
    const tick = (t: number) => {
      setAngle((((t - t0) / PERIOD) * 360) % 360);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const blips = useMemo<Blip[]>(() => {
    if (!data) return [];
    // exploited: the left half (180°–360°), nearer the centre = more recent
    const exSrc = data.signals.filter((s) => s.type === "exploited").slice(0, 6);
    const ex = exSrc
      .map((s, i) => {
        const d = daysAgo(s.at);
        return {
          id: s.id, label: s.id, sub: `${(s as { product?: string }).product || vendorName(s.vendor)} · exploited`, kind: "exploit" as const,
          // even spread across the left half, so labels never stack; small jitter keeps it organic
          a: 198 + (i + 0.5) * (144 / exSrc.length) + ((hash(s.id) % 9) - 4), r: 80 + Math.min(1, Math.sqrt(Math.max(d, 1) / 21)) * (R - 110) + (i % 2) * 26, url: s.url,
        };
      });
    // retiring: the right half (0°–180°), nearer the centre = sooner
    const upSrc = data.upcoming.slice(0, 6);
    const up = upSrc.map((u, i) => ({
      id: u.id, label: u.id.length > 22 ? u.id.slice(0, 21) + "…" : u.id, sub: `${vendorName(u.vendor)} · ${u.days === 0 ? "today" : `in ${u.days}d`}`, kind: "break" as const,
      a: 18 + (i + 0.5) * (144 / upSrc.length) + ((hash(u.id) % 9) - 4), r: 80 + Math.min(1, Math.sqrt(Math.max(u.days, 1) / 90)) * (R - 110) + (i % 2) * 26, url: u.url,
    }));
    return [...ex, ...up];
  }, [data]);

  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="h-auto w-full" role="img" aria-label="Live radar of newly exploited vulnerabilities and upcoming model shutdowns">
      <defs>
        <radialGradient id="rd-glow">
          <stop offset="0" stopColor="#6e8bff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#6e8bff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rd-sweep" gradientTransform="rotate(90)">
          <stop offset="0" stopColor="#6e8bff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#6e8bff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx={C} cy={C} r={R + 20} fill="url(#rd-glow)" />
      {[0.32, 0.56, 0.8, 1].map((k) => (
        <circle key={k} cx={C} cy={C} r={R * k} fill="none" stroke="#2a3850" strokeWidth={k === 1 ? 1.5 : 1} strokeDasharray={k === 1 ? undefined : "2 6"} />
      ))}
      {Array.from({ length: 60 }).map((_, i) => (
        <line key={i} x1={C} y1={C - R} x2={C} y2={C - R + (i % 5 === 0 ? 12 : 5)} stroke="#3a4a66" strokeWidth={i % 5 === 0 ? 2 : 1} transform={`rotate(${i * 6} ${C} ${C})`} />
      ))}
      <line x1={C - R} y1={C} x2={C + R} y2={C} stroke="#1f2a3d" />
      <line x1={C} y1={C - R} x2={C} y2={C + R} stroke="#1f2a3d" />
      <text x={C + R - 6} y={C - 10} textAnchor="end" className="fill-signal text-[12px] font-semibold">
        retiring
      </text>
      <text x={C - R + 6} y={C - 10} className="fill-[#ff8b8e] text-[12px] font-semibold">
        exploited
      </text>

      {/* the sweep: a fading wedge behind a bright hand */}
      {!still && (
        <g transform={`rotate(${angle} ${C} ${C})`}>
          {Array.from({ length: 14 }).map((_, i) => (
            <path
              key={i}
              d={`M${C} ${C} L${C} ${C - R} A${R} ${R} 0 0 0 ${C - R * Math.sin(((i + 1) * 3 * Math.PI) / 180)} ${C - R * Math.cos(((i + 1) * 3 * Math.PI) / 180)} Z`}
              fill="#6e8bff"
              opacity={0.05}
            />
          ))}
          <line x1={C} y1={C} x2={C} y2={C - R} stroke="#a9b8ff" strokeWidth="2" />
        </g>
      )}

      {blips.map((b, n) => {
        const rad = ((b.a - 90) * Math.PI) / 180;
        const x = C + b.r * Math.cos(rad);
        const y = C + b.r * Math.sin(rad);
        // how long since the hand passed this blip (degrees), 0 = just now
        const since = still ? 0 : (angle - b.a + 360) % 360;
        const glow = still ? 0.8 : Math.max(0, 1 - since / 120);
        const color = b.kind === "exploit" ? "#e5484d" : "#f2a51a";
        const right = x > C;
        return (
          <a key={b.id} href={b.url} target="_blank" rel="noreferrer">
            <circle cx={x} cy={y} r={4 + glow * 10} fill={color} opacity={glow * 0.25} />
            <circle cx={x} cy={y} r={4.5} fill={color} opacity={0.35 + glow * 0.65} />
            <g opacity={still ? (n % 2 === 0 ? 1 : 0) : Math.max(0, glow * 1.6 - 0.4)} style={{ transition: "opacity 120ms linear" }}>
              <text x={right ? x + 12 : x - 12} y={y - 2} textAnchor={right ? "start" : "end"} className="fill-white font-mono text-[12.5px]">
                {b.label}
              </text>
              <text x={right ? x + 12 : x - 12} y={y + 14} textAnchor={right ? "start" : "end"} className="fill-[#8d99ad] text-[11.5px]">
                {b.sub}
              </text>
            </g>
          </a>
        );
      })}

      <circle cx={C} cy={C} r="34" fill="#0f1724" stroke="#3a4a66" />
      <text x={C} y={C - 2} textAnchor="middle" className="fill-white text-[11px] font-semibold">
        your
      </text>
      <text x={C} y={C + 12} textAnchor="middle" className="fill-white text-[11px] font-semibold">
        repos
      </text>
    </svg>
  );
}

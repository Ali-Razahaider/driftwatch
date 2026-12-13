"use client";

import { useEffect, useState } from "react";
import { cx } from "../ui";
import { daysAgo, shortDate, useSignals, vendorName } from "./signals";

const W = 1200;
const TODAY = 560;
const AXIS = 200;
// sqrt scales spread the crowded near-term events without hiding the far ones
const pastX = (d: number) => TODAY - 190 * Math.sqrt(Math.min(d, 21) / 21);
const futureX = (d: number) => TODAY + 215 * Math.sqrt(Math.min(d, 90) / 90);

/** The signature visual: what changed in the world this week, drifting toward today. Real data from /api/signals. */
export function Horizon() {
  const data = useSignals();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (data) requestAnimationFrame(() => setOn(true));
  }, [data]);

  const exploited = (data?.signals ?? []).filter((s) => s.type === "exploited" && daysAgo(s.at) <= 21).slice(0, 6);
  const upcoming = (data?.upcoming ?? []).slice(0, 6);
  // Callout lists: ordered so leader lines never cross (see DESIGN.md).
  const ex = exploited.map((s) => ({ s, x: pastX(daysAgo(s.at)) })).sort((a, b) => b.x - a.x);
  const up = upcoming.map((u) => ({ u, x: futureX(u.days) })).sort((a, b) => b.x - a.x);

  return (
    <div className="relative overflow-hidden rounded-[20px] bg-stage text-white shadow-[0_40px_80px_-40px_rgba(15,23,36,.6)]">
      <div className="grain-dark absolute inset-0 opacity-60" />
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-stage-line px-5 py-3.5 text-[13px]">
        <span className="flex items-center gap-2 font-medium text-[#c9d2e0]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sweep opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-sweep" />
          </span>
          On watch now
        </span>
        <span className="flex gap-4 text-[#8d99ad]">
          <span>
            <b className="font-semibold text-[#ff8b8e]">{data ? exploited.length : "–"}</b> newly exploited, last 3 weeks
          </span>
          <span>
            <b className="font-semibold text-signal">{data ? data.retiring_90d : "–"}</b> models retiring in 90 days
          </span>
        </span>
      </div>

      {/* desktop: the horizon */}
      <svg viewBox={`0 0 ${W} 390`} className="relative hidden w-full md:block" role="img" aria-label="Timeline of newly exploited vulnerabilities and upcoming model retirements">
        <defs>
          <linearGradient id="hz-sweep" x1="0" x2="1">
            <stop offset="0" stopColor="#6e8bff" stopOpacity="0" />
            <stop offset="1" stopColor="#6e8bff" stopOpacity="0.22" />
          </linearGradient>
        </defs>
        <g className="horizon-sweep">
          <rect x="-140" y="24" width="140" height="350" fill="url(#hz-sweep)" />
          <rect x="-2" y="24" width="2" height="350" fill="#6e8bff" opacity="0.5" />
        </g>

        <text x="40" y="38" className="fill-[#ff8b8e] text-[12.5px] font-semibold">Exploited in the wild · CISA KEV</text>
        <text x="798" y={AXIS + 22} className="fill-signal text-[12.5px] font-semibold">Scheduled shutdowns · vendor notices</text>

        <line x1="40" x2={W - 40} y1={AXIS} y2={AXIS} stroke="#2a3850" strokeWidth="1.5" />
        {[21, 7, 1].map((d) => (
          <text key={`p${d}`} x={pastX(d)} y={AXIS + 20} textAnchor="middle" className="fill-[#56657d] font-mono text-[11px]">
            −{d}d
          </text>
        ))}
        {[7, 30, 90].map((d) => (
          <text key={`f${d}`} x={futureX(d)} y={AXIS - 12} textAnchor="middle" className="fill-[#56657d] font-mono text-[11px]">
            +{d}d
          </text>
        ))}

        {ex.map(({ s, x }, i) => {
          const y = 66 + i * 22;
          const e = s as { id: string; product: string; vendor: string; at: string };
          const end = 336;
          return (
            <g key={e.id} style={{ opacity: on ? 1 : 0, transition: `opacity 700ms var(--ease-out) ${i * 120}ms` }}>
              <path d={`M${end} ${y - 4} H${x} V${AXIS}`} fill="none" stroke="#e5484d" strokeOpacity="0.45" strokeWidth="1" />
              <circle cx={x} cy={AXIS} r="4.5" fill="#e5484d" />
              <a href={`https://nvd.nist.gov/vuln/detail/${e.id}`} target="_blank" rel="noreferrer">
                <text x="40" y={y} className="fill-[#f2f4f8] font-mono text-[12.5px]">
                  {e.id}
                </text>
                <text x="166" y={y} className="fill-[#8d99ad] text-[12px]">
                  {(e.product || vendorName(e.vendor)).slice(0, 18)} · {shortDate(e.at)}
                </text>
              </a>
            </g>
          );
        })}

        {up.map(({ u, x }, i) => {
          const y = AXIS + 46 + i * 22;
          const start = 790;
          return (
            <g key={u.id} style={{ opacity: on ? 1 : 0, transition: `opacity 700ms var(--ease-out) ${300 + i * 120}ms` }}>
              <path d={`M${start} ${y - 4} H${x} V${AXIS}`} fill="none" stroke="#f2a51a" strokeOpacity="0.5" strokeWidth="1" />
              <rect x={x - 4.5} y={AXIS - 4.5} width="9" height="9" rx="1.5" transform={`rotate(45 ${x} ${AXIS})`} fill="#f2a51a" />
              <a href={u.url} target="_blank" rel="noreferrer">
                <text x={start + 8} y={y} className="fill-[#f2f4f8] font-mono text-[12.5px]">
                  {u.id.length > 28 ? u.id.slice(0, 27) + "…" : u.id}
                </text>
                <text x={W - 40} y={y} textAnchor="end" className="fill-[#8d99ad] text-[12px]">
                  {vendorName(u.vendor)} · {u.days === 0 ? "today" : `${u.days}d`}
                </text>
              </a>
            </g>
          );
        })}

        <line x1={TODAY} x2={TODAY} y1="54" y2="360" stroke="#f3f4f0" strokeOpacity="0.5" strokeDasharray="3 4" />
        <circle cx={TODAY} cy={AXIS} r="6" fill="#6e8bff" className="ping" />
        <circle cx={TODAY} cy={AXIS} r="5" fill="#f3f4f0" />
        <rect x={TODAY - 26} y="34" width="52" height="20" rx="10" fill="#f3f4f0" />
        <text x={TODAY} y="48" textAnchor="middle" className="fill-[#0f1724] text-[11.5px] font-semibold">
          today
        </text>
      </svg>

      {/* mobile: the same data as a list */}
      <div className="relative grid gap-5 p-5 md:hidden">
        <List title="Exploited in the wild" tone="text-[#ff8b8e]" rows={exploited.slice(0, 4).map((s) => [s.id, `${(s as { product: string }).product} · ${shortDate(s.at)}`])} />
        <List title="Scheduled shutdowns" tone="text-signal" rows={upcoming.slice(0, 4).map((u) => [u.id, `${vendorName(u.vendor)} · ${u.days === 0 ? "today" : `in ${u.days} day${u.days === 1 ? "" : "s"}`}`])} />
      </div>
    </div>
  );
}

function List({ title, tone, rows }: { title: string; tone: string; rows: [string, string][] }) {
  return (
    <div>
      <p className={cx("text-[12.5px] font-semibold", tone)}>{title}</p>
      <ul className="mt-2 space-y-2">
        {rows.map(([a, b]) => (
          <li key={a} className="min-w-0">
            <span className="block truncate font-mono text-[13px] text-white">{a}</span>
            <span className="block truncate text-[12px] text-[#8d99ad]">{b}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

"use client";

import { ChevronDown, MessageCircle, Quote, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { cleanQuote, fmtDate, type Finding } from "@/lib/api";
import { FixPanel } from "./FixPanel";
import { CodeLines } from "./Report";
import { cx, StateChip } from "./ui";

const BAR: Record<string, string> = {
  exploded: "bg-red", rerouted: "bg-violet", unsupported: "bg-orange", ticking: "bg-fuse",
  exploited: "bg-red", reachable: "bg-red", imported: "bg-orange",
};

export function plainTitle(f: Finding): string {
  const d = f.details;
  if (f.category === "security") {
    const n = d.vulns?.length ?? 0;
    const kev = d.vulns?.filter((v) => v.kev).length ?? 0;
    return `${d.package} ${d.version} has ${n} known vulnerabilit${n === 1 ? "y" : "ies"}${kev ? `, ${kev} exploited in the wild` : ""}`;
  }
  const name = d.kind === "language" ? `${d.platform_label} ${f.identifier}` : f.identifier;
  switch (f.state) {
    case "exploded":
      return `${name} was shut down by ${d.platform_label}${f.deadline ? ` on ${fmtDate(f.deadline)}` : ""}`;
    case "rerouted":
      return `${name} is retired; ${d.platform_label} silently routes it to another model`;
    case "unsupported":
      return `${name} no longer gets security updates`;
    case "ticking":
      return d.kind === "language" ? `${name} loses security support in ${d.days_left} days` : `${name} shuts down in ${d.days_left} days`;
    default:
      return `${name} is deprecated`;
  }
}

export function FindingRow({ f, repo, sha, onExplain, defaultOpen = false }: { f: Finding; repo: string; sha: string; onExplain: (f: Finding) => void; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const d = f.details;
  const where = f.locations[0];
  const vulns = d.vulns || [];
  return (
    <li className="relative">
      <span className={cx("absolute inset-y-3 left-0 w-1 rounded-full", BAR[f.state] || "bg-line")} aria-hidden />
      <div className="flex flex-col gap-3 py-4 pr-1 pl-5 sm:flex-row sm:items-start">
        <button onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-left" aria-expanded={open}>
          <span className="flex flex-wrap items-center gap-2">
            <StateChip state={f.state} />
            {f.is_new && <span className="rounded-full bg-blue-tint px-2 py-0.5 text-xs font-semibold text-blue">New</span>}
          </span>
          <span className="mt-1.5 block text-[15px] leading-snug font-semibold">{plainTitle(f)}</span>
          {where && (
            <span className="mt-1 block truncate font-mono text-[12px] text-ink-3">
              {where.path}:{where.line}
              {f.locations.length > 1 && ` · +${f.locations.length - 1} more`}
            </span>
          )}
        </button>
        <div className="flex shrink-0 items-center gap-1 self-start">
          <button
            onClick={() => onExplain(f)}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-ink ring-1 ring-line hover:bg-ink hover:text-white hover:ring-ink"
          >
            <MessageCircle className="h-3.5 w-3.5" /> Explain
          </button>
          <button onClick={() => setOpen(!open)} aria-label={open ? "Hide details" : "Show details"} className="rounded-full p-2 text-ink-3 hover:bg-line-2 hover:text-ink">
            <ChevronDown className={cx("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-3 pr-1 pb-5 pl-5">
          {f.locations.length > 0 && <CodeLines repo={repo} sha={sha} locations={f.locations} max={2} />}
          {f.category === "break" && f.quote && (
            <blockquote className="flex gap-2.5 rounded-xl bg-bg px-4 py-3 text-[13px] text-ink-2">
              <Quote className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden />
              <span>
                <span className="italic">{cleanQuote(f.quote)}</span>{" "}
                {f.source_url && (
                  <a href={f.source_url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-blue not-italic hover:underline">
                    Source
                  </a>
                )}
              </span>
            </blockquote>
          )}
          {f.category === "security" && vulns.length > 0 && (
            <ul className="divide-y divide-line overflow-hidden rounded-xl ring-1 ring-line">
              {vulns.slice(0, 4).map((v) => (
                <li key={v.id} className="px-4 py-2.5 text-[13px]">
                  <span className="flex flex-wrap items-center gap-2">
                    <a href={v.url} target="_blank" rel="noreferrer" className="font-mono text-[12px] text-blue hover:underline">
                      {v.cves[0] || v.id}
                    </a>
                    <span className="font-semibold capitalize text-ink-2">{v.severity}</span>
                    {v.kev && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-tint px-2 py-px text-[11px] font-semibold text-red">
                        <ShieldAlert className="h-3 w-3" /> Exploited in the wild
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-ink">{v.plain || v.summary}</span>
                </li>
              ))}
              {vulns.length > 4 && <li className="px-4 py-2 text-[12px] text-ink-3">+ {vulns.length - 4} more advisories</li>}
            </ul>
          )}
          {f.fix && (
            <p className="text-[14px]">
              <span className="font-semibold">Fix: </span>
              {f.fix}
            </p>
          )}
          {(f.category === "break" ? d.scope === "prod" : vulns.some((v) => v.fixed.length > 0)) && <FixPanel findingId={f.id} identifier={f.identifier} />}
        </div>
      )}
    </li>
  );
}

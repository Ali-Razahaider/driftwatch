"use client";

import { daysUntil, fmtDate, PLATFORM_LABEL, type Retirement } from "@/lib/api";
import { cx } from "./ui";

export function retirementName(r: Pick<Retirement, "identifier" | "kind" | "platform" | "vendor">) {
  return r.kind === "language" ? `${PLATFORM_LABEL[r.platform] || r.vendor} ${r.identifier}` : r.identifier;
}

export function CountdownPill({ iso, behavior }: { iso: string | null; behavior?: string }) {
  const d = daysUntil(iso);
  if (d === null) return <span className="rounded-full bg-line-2 px-2.5 py-1 text-xs font-semibold text-ink-2">Deprecated</span>;
  if (d <= 0)
    return behavior === "reroute" ? (
      <span className="rounded-full bg-violet-tint px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-violet">Rerouted</span>
    ) : (
      <span className="rounded-full bg-red-tint px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-red">Shut down</span>
    );
  return (
    <span
      className={cx(
        "rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap tabular-nums",
        d <= 30 ? "bg-fuse text-white" : d <= 90 ? "bg-orange-tint text-orange" : "bg-green-tint text-green",
      )}
    >
      {d} day{d === 1 ? "" : "s"}
    </span>
  );
}

/** A clean list of upcoming/recent shutdowns. */
export function DeparturesBoard({ rows, title, subtitle }: { rows: Retirement[]; title?: string; subtitle?: string; compact?: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)]">
      {(title || subtitle) && (
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3.5">
          {title && <h2 className="font-semibold">{title}</h2>}
          {subtitle && <p className="text-right text-xs text-ink-3">{subtitle}</p>}
        </div>
      )}
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.platform + r.identifier} className="flex items-center justify-between gap-4 px-5 py-3">
            <span className="min-w-0">
              <code className="block truncate font-mono text-[13px]">{retirementName(r)}</code>
              <span className="block text-xs text-ink-3">
                {PLATFORM_LABEL[r.platform] || r.vendor} · {fmtDate(r.shutdown_on)}
              </span>
            </span>
            <CountdownPill iso={r.shutdown_on} behavior={r.behavior} />
          </li>
        ))}
      </ul>
    </div>
  );
}

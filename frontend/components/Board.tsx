"use client";

import { departureStatus, PLATFORM_LABEL, type Retirement } from "@/lib/api";
import { cx } from "./ui";

/** A row of split-flap cells. `width` pads/truncates so columns line up like a real board. */
export function Flaps({ text, width, row = 0, className, animate = true }: { text: string; width: number; row?: number; className?: string; animate?: boolean }) {
  const t = text.length > width ? text.slice(0, width - 1) + "…" : text.padEnd(width, " ");
  return (
    <span className={cx("flaps", className)} aria-label={text}>
      {Array.from(t).map((ch, i) => (
        <span
          key={i}
          aria-hidden
          className={cx("flap", ch === " " && "blank", animate && "flap-in")}
          style={{ ["--i" as string]: i, ["--row" as string]: row }}
        >
          {ch === " " ? "·" : ch}
        </span>
      ))}
    </span>
  );
}

function shortDate(iso: string | null) {
  if (!iso) return "TBA";
  const d = new Date(iso + "T00:00:00Z");
  return `${String(d.getUTCDate()).padStart(2, "0")} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }).toUpperCase()} ${String(d.getUTCFullYear()).slice(2)}`;
}

export function DeparturesBoard({ rows, title = "Departures", subtitle, compact = false }: { rows: Retirement[]; title?: string; subtitle?: string; compact?: boolean }) {
  const idW = compact ? 17 : 30;
  return (
    <div className="board overflow-hidden p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <div className="font-board text-xl font-semibold tracking-wide text-amber sm:text-2xl">{title}</div>
        {subtitle && <div className="text-right text-xs text-[#8b93a1]">{subtitle}</div>}
      </div>
      <div className="overflow-x-auto">
        <table className={cx("w-full border-separate border-spacing-y-1.5 font-board", compact ? "text-[12px] sm:text-[14px] xl:text-[15px]" : "text-[13px] sm:text-[17px]")}>
          <thead>
            <tr className="text-left text-[11px] font-medium tracking-wider text-[#8b93a1] sm:text-xs">
              <th className={cx("px-1 pb-1 font-medium", compact && "hidden sm:table-cell")}>Date</th>
              <th className="px-1 pb-1 font-medium">Model / runtime</th>
              {!compact && <th className="hidden px-1 pb-1 font-medium md:table-cell">Vendor</th>}
              <th className="px-1 pb-1 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const st = departureStatus(r);
              return (
                <tr key={r.platform + r.identifier} title={r.quote || undefined}>
                  <td className={cx("px-1 align-middle", compact && "hidden sm:table-cell")}>
                    <Flaps text={shortDate(r.shutdown_on)} width={9} row={i} />
                  </td>
                  <td className="px-1 align-middle">
                    <Flaps text={r.identifier} width={idW} row={i} />
                  </td>
                  {!compact && (
                    <td className="hidden px-1 align-middle md:table-cell">
                      <Flaps text={PLATFORM_LABEL[r.platform] || r.vendor} width={11} row={i} />
                    </td>
                  )}
                  <td className="px-1 align-middle">
                    <span className={cx("flaps", st.cls)}>
                      <Flaps text={st.label} width={10} row={i} className={st.cls} />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

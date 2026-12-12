"use client";

import { ExternalLink, Rss, Search } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { DeparturesBoard } from "@/components/Board";
import { cx, Spinner } from "@/components/ui";
import { api, cleanQuote, daysUntil, departureStatus, fmtDate, PLATFORM_LABEL, type Retirement } from "@/lib/api";

type Change = { platform: string; identifier: string; change: string; old: string; new: string; source_url: string; ts: string };
type Stats = { total: number; upcoming: number; platforms: { platform: string; count: number }[]; next: Retirement[]; sources: number; last_refresh: string | null };

export default function RetirementsPage() {
  const [all, setAll] = useState<Retirement[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState("");
  const [windowSel, setWindowSel] = useState<"upcoming" | "past" | "all">("upcoming");
  const [kind, setKind] = useState<"" | "model" | "runtime" | "action">("");
  const [open, setOpen] = useState<string | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);

  useEffect(() => {
    document.title = "Retirements · Defuse";
    api<Retirement[]>("/api/retirements?limit=1000").then(setAll).catch(() => setAll([]));
    api<Stats>("/api/retirements/stats").then(setStats).catch(() => {});
    api<Change[]>("/api/retirements/changes?limit=8").then(setChanges).catch(() => {});
  }, []);

  const rows = useMemo(() => {
    if (!all) return [];
    const needle = q.trim().toLowerCase();
    return all
      .filter((r) => !platform || r.platform === platform)
      .filter((r) => !kind || (kind === "runtime" ? r.kind === "runtime" || r.kind === "language" : kind === "model" ? !["runtime", "language", "action"].includes(r.kind) : r.kind === kind))
      .filter((r) => !needle || r.identifier.toLowerCase().includes(needle) || r.replacement.toLowerCase().includes(needle))
      .filter((r) => {
        const d = daysUntil(r.shutdown_on);
        if (windowSel === "upcoming") return d === null || d > 0;
        if (windowSel === "past") return d !== null && d <= 0;
        return true;
      })
      .sort((a, b) => {
        const da = a.shutdown_on || "9999", db = b.shutdown_on || "9999";
        return windowSel === "past" ? db.localeCompare(da) : da.localeCompare(db);
      });
  }, [all, q, platform, windowSel, kind]);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
        <div className="min-w-0">
          <h1 className="display text-[2.6rem] font-semibold sm:text-[3.4rem]">Retirements</h1>
          <p className="mt-3 max-w-md leading-relaxed text-ink-2">
            Every AI model, runtime and CI action we track, with the shutdown date and a quote from the vendor&apos;s own page. Defuse re-reads these pages
            daily.
          </p>
          {stats && (
            <dl className="mt-6 grid max-w-md grid-cols-3 gap-3">
              {[
                [stats.total, "tracked"],
                [stats.upcoming, "upcoming"],
                [stats.sources, "vendor pages"],
              ].map(([n, l]) => (
                <div key={l} className="rounded-2xl bg-panel px-4 py-3 shadow-[0_0_0_1px_var(--color-line)]">
                  <dd className="display text-3xl font-semibold">{n}</dd>
                  <dt className="text-xs text-ink-3">{l}</dt>
                </div>
              ))}
            </dl>
          )}
          {stats?.last_refresh && (
            <p className="mt-3 flex flex-wrap items-center gap-x-3 text-xs text-ink-3">
              <span>Last checked {fmtDate(stats.last_refresh, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} UTC</span>
              <a href="/api/retirements/feed.xml" className="inline-flex items-center gap-1 font-semibold text-blue hover:underline">
                <Rss className="h-3 w-3" /> RSS feed of changes
              </a>
            </p>
          )}
          <div className="mt-6 max-w-md">
            <h2 className="text-sm font-semibold">Recently changed</h2>
            {changes.length === 0 ? (
              <p className="mt-1 text-sm text-ink-3">No vendor changes since the last check. New retirements and moved dates show up here and in the feed.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-sm">
                {changes.map((c) => (
                  <li key={c.platform + c.identifier + c.ts} className="text-ink-2">
                    <code className="font-mono text-[12.5px] text-ink">{c.identifier}</code>{" "}
                    {c.change === "added" ? `retires ${fmtDate(c.new)}` : c.change === "date_changed" ? `moved ${fmtDate(c.old)} → ${fmtDate(c.new)}` : `now ${c.new}`}
                    <span className="text-ink-3"> · {PLATFORM_LABEL[c.platform] || c.platform}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {stats ? <div className="min-w-0"><DeparturesBoard rows={stats.next.slice(0, 6)} title="Shutting down next" /></div> : <div className="h-72 animate-pulse rounded-2xl bg-panel" />}
      </div>

      {/* filters */}
      <div className="mt-12 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex flex-1 items-center gap-2 rounded-full bg-panel px-4 ring-1 ring-line focus-within:ring-ink">
          <Search className="h-4 w-4 text-ink-3" aria-hidden />
          <label htmlFor="q" className="sr-only">
            Search
          </label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a model or runtime, e.g. gpt-4o or python3.9" className="w-full bg-transparent py-2 font-mono text-sm outline-none placeholder:font-sans placeholder:text-ink-3" />
        </div>
        <label htmlFor="kind" className="sr-only">
          Type
        </label>
        <select id="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="rounded-full bg-panel px-4 py-2 text-sm ring-1 ring-line">
          <option value="">All types</option>
          <option value="model">AI models and APIs</option>
          <option value="runtime">Runtimes and languages</option>
          <option value="action">CI actions</option>
        </select>
        <label htmlFor="platform" className="sr-only">
          Vendor
        </label>
        <select id="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} className="rounded-full bg-panel px-4 py-2 text-sm ring-1 ring-line">
          <option value="">All vendors</option>
          {stats?.platforms.map((p) => (
            <option key={p.platform} value={p.platform}>
              {PLATFORM_LABEL[p.platform] || p.platform} ({p.count})
            </option>
          ))}
        </select>
        <div className="flex rounded-full bg-panel p-1 text-sm ring-1 ring-line">
          {(["upcoming", "past", "all"] as const).map((w) => (
            <button key={w} onClick={() => setWindowSel(w)} className={cx("rounded-full px-3.5 py-1.5 font-medium capitalize", windowSel === w ? "bg-ink text-white" : "text-ink-2")}>
              {w === "past" ? "Already retired" : w}
            </button>
          ))}
        </div>
      </div>

      {/* table */}
      <div className="mt-4 overflow-hidden rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)]">
        {all === null ? (
          <div className="flex justify-center py-16 text-ink-3">
            <Spinner />
          </div>
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-ink-2">No retirements match. Try another search or vendor.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-bg text-left text-xs text-ink-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">Identifier</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Vendor</th>
                <th className="px-4 py-2.5 font-medium">Shutdown</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Replace with</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.slice(0, 300).map((r) => {
                const key = r.platform + r.identifier;
                const st = departureStatus(r);
                const d = daysUntil(r.shutdown_on);
                return (
                  <Fragment key={key}>
                    <tr onClick={() => setOpen(open === key ? null : key)} className="cursor-pointer hover:bg-bg">
                      <td className="px-4 py-2.5 font-mono text-[13px] break-all">{r.kind === "language" ? `${PLATFORM_LABEL[r.platform]} ${r.identifier}` : r.identifier}</td>
                      <td className="hidden px-4 py-2.5 text-ink-2 sm:table-cell">{PLATFORM_LABEL[r.platform] || r.platform}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={cx("mr-2 inline-block h-2 w-2 rounded-full", st.label === "DEPARTED" ? "bg-red" : st.label === "REROUTED" ? "bg-violet" : st.label === "FINAL CALL" ? "bg-orange" : st.label === "BOARDING" ? "bg-amber" : "bg-green")} aria-hidden />
                        {fmtDate(r.shutdown_on)}
                        {d !== null && d > 0 && <span className="ml-1.5 text-xs text-ink-3">in {d}d</span>}
                        {r.behavior === "reroute" && d !== null && d <= 0 && <span className="ml-1.5 text-xs text-violet">rerouted</span>}
                      </td>
                      <td className="hidden max-w-[16rem] truncate px-4 py-2.5 text-ink-2 md:table-cell">{/^(none|n\/a|null|-)?$/i.test(r.replacement.trim()) ? "—" : r.replacement}</td>
                    </tr>
                    {open === key && (
                      <tr className="bg-bg">
                        <td colSpan={4} className="px-4 pt-1 pb-4">
                          <p className="text-sm text-ink-2 italic">&ldquo;{cleanQuote(r.quote)}&rdquo;</p>
                          <a href={r.source_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-blue hover:underline">
                            Source <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {rows.length > 300 && <p className="mt-2 text-xs text-ink-3">Showing 300 of {rows.length}. Search to narrow down.</p>}
    </div>
  );
}

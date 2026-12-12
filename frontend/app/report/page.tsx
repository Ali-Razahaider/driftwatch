"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Flaps } from "@/components/Board";
import { Grade } from "@/components/Grade";
import { RepoInput } from "@/components/RepoInput";
import { Spinner } from "@/components/ui";
import { api, compact } from "@/lib/api";

type Report = {
  repos_scanned: number;
  repos_total: number;
  with_exploded: number;
  with_rerouted: number;
  with_ticking: number;
  with_exploited: number;
  pct_exploded: number;
  vulnerable_packages: number;
  skippable: number;
  pct_skippable: number;
  top_identifiers: { identifier: string; vendor: string; repos: number }[];
  vendors: { vendor: string; count: number }[];
  repos: {
    repo: string;
    stars: number;
    scan_id: string;
    grade: string;
    headline: string;
    exploded: number;
    rerouted: number;
    ticking: number;
    exploited: number;
    worst: { identifier: string; vendor: string; where: string } | null;
  }[];
};

export default function ReportPage() {
  const [r, setR] = useState<Report | null>(null);
  useEffect(() => {
    document.title = "State of the stack · Defuse";
    api<Report>("/api/report").then(setR).catch(() => {});
  }, []);

  if (!r)
    return (
      <div className="flex justify-center py-32 text-ink-3">
        <Spinner />
      </div>
    );
  const maxVendor = Math.max(1, ...r.vendors.map((v) => v.count));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-sm text-ink-3">State of the stack · December 2026</p>
      <h1 className="mt-2 max-w-3xl text-[2.3rem] leading-[1.1] font-semibold tracking-tight text-balance sm:text-[2.9rem]">
        {r.with_exploded} of {r.repos_scanned} popular AI and serverless repos ship code that calls an API that has already been shut down.
      </h1>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-ink-2">
        We scanned {r.repos_scanned} widely used open-source repos with Defuse. Every number below links to a report with the exact file, line and vendor
        notice.
      </p>

      <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-4">
        {[
          [`${r.pct_exploded}%`, "call at least one retired API in production code"],
          [r.with_ticking, "have a time bomb set to go off within a year"],
          [r.with_exploited, "lock a dependency version attackers are exploiting now"],
          [`${r.pct_skippable}%`, `of ${compact(r.vulnerable_packages)} dependency alerts are for packages the code never imports`],
        ].map(([n, l]) => (
          <div key={l as string} className="bg-panel p-5">
            <dd className="text-3xl font-semibold tracking-tight">{n}</dd>
            <dt className="mt-1 text-sm leading-snug text-ink-2">{l}</dt>
          </div>
        ))}
      </dl>

      <div className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <section className="board min-w-0 p-5 sm:p-6">
          <h2 className="font-board text-2xl font-semibold text-amber">Most common retired IDs in the wild</h2>
          <p className="mt-1 text-xs text-[#8b93a1]">Hard-coded in production code, counted once per repo</p>
          <ol className="mt-5 space-y-2 overflow-x-auto">
            {r.top_identifiers.map((t, i) => (
              <li key={t.identifier + t.vendor} className="flex items-center gap-3 font-board text-[13px] sm:text-[15px]">
                <Flaps text={t.identifier} width={24} row={i} />
                <span className="flaps status-departed">
                  <Flaps text={`${t.repos} REPO${t.repos === 1 ? "" : "S"}`} width={7} row={i} />
                </span>
                <span className="hidden text-xs text-[#8b93a1] sm:inline">{t.vendor}</span>
              </li>
            ))}
          </ol>
        </section>
        <section className="min-w-0 rounded-xl border border-line bg-panel p-5 sm:p-6">
          <h2 className="font-semibold">Retired-API findings by vendor</h2>
          <ul className="mt-4 space-y-3">
            {r.vendors.map((v) => (
              <li key={v.vendor}>
                <div className="flex justify-between text-sm">
                  <span>{v.vendor}</span>
                  <span className="text-ink-3">{v.count}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-line-2">
                  <div className="h-2 rounded-full bg-ink" style={{ width: `${(100 * v.count) / maxVendor}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">Every repo we scanned</h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-bg text-left text-xs text-ink-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">Repo</th>
                <th className="px-4 py-2.5 font-medium">Grade</th>
                <th className="px-4 py-2.5 font-medium">Already broken</th>
                <th className="px-4 py-2.5 font-medium">Example</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.repos.map((x) => (
                <tr key={x.repo} className="hover:bg-bg">
                  <td className="px-4 py-2.5">
                    <Link href={`/scan/${x.scan_id}`} className="font-mono text-[13px] hover:underline">
                      {x.repo}
                    </Link>
                    <span className="ml-2 text-xs text-ink-3">{compact(x.stars)}★</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <Grade grade={x.grade} />
                  </td>
                  <td className="px-4 py-2.5">{x.exploded + x.rerouted || "—"}</td>
                  <td className="max-w-[22rem] px-4 py-2.5 text-ink-2">
                    {x.worst ? (
                      <span className="block truncate">
                        <code className="font-mono text-[12.5px] text-ink">{x.worst.identifier}</code> in <span className="font-mono text-[12.5px]">{x.worst.where}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-ink-3">
          Method: default branch at scan time; only quoted literals in production code count; tests, examples and docs excluded; dates from each vendor&apos;s own
          retirement page. Maintainers: re-scan anytime, the report updates automatically.
        </p>
      </section>

      <section className="mt-14 rounded-xl border border-line bg-panel p-6 sm:p-8">
        <h2 className="text-xl font-semibold">Check your own repo</h2>
        <div className="mt-4 max-w-xl">
          <RepoInput size="md" />
        </div>
      </section>
    </div>
  );
}

"use client";

import { ArrowRight, Bell, Bot, Braces, FileWarning, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DeparturesBoard } from "@/components/Board";
import { RepoInput } from "@/components/RepoInput";
import { Grade } from "@/components/Grade";
import { StateChip } from "@/components/ui";
import { api, compact, type Retirement, type Scan } from "@/lib/api";

type Stats = { scans: number; repos: number; time_bombs_found: number; exploited_found: number; retirements_tracked: number; sources: number };

export default function Landing() {
  const [board, setBoard] = useState<Retirement[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<Scan[]>([]);

  useEffect(() => {
    Promise.all([
      api<Retirement[]>("/api/retirements?window=past&limit=40"),
      api<Retirement[]>("/api/retirements?window=upcoming&limit=40"),
    ])
      .then(([past, upcoming]) => {
        const PREFER = ["openai", "anthropic", "gemini-api", "aws-lambda", "mistral", "github-actions"];
        const pick = (rows: Retirement[], n: number) => {
          const seen = new Set<string>();
          return PREFER.flatMap((p) => rows.filter((r) => r.platform === p && r.identifier.length <= 24))
            .filter((r) => !seen.has(r.platform) && seen.add(r.platform))
            .slice(0, n)
            .sort((a, b) => (a.shutdown_on || "").localeCompare(b.shutdown_on || ""));
        };
        setBoard([...pick(past, 3), ...pick(upcoming, 5)]);
      })
      .catch(() => setBoard([]));
    api<Stats>("/api/stats").then(setStats).catch(() => {});
    api<Scan[]>("/api/scans/recent?limit=6").then(setRecent).catch(() => {});
  }, []);

  return (
    <>
      {/* ------------------------------------------------------------ hero */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:items-center lg:pt-20">
        <div className="min-w-0">
          <h1 className="text-[2.6rem] leading-[1.04] font-semibold tracking-[-0.03em] text-balance sm:text-[3.4rem]">
            Find the time bombs in your code.
          </h1>
          <p className="mt-5 max-w-[34rem] text-[17px] leading-relaxed text-ink-2">
            AI models, runtimes and CI actions get retired every month, and code that calls them breaks without warning. Paste a repo and Defuse
            shows the exact line that will break, the vendor&apos;s own notice, and the few vulnerabilities that actually matter.
          </p>
          <div className="mt-8 max-w-[34rem]">
            <RepoInput />
          </div>
          <p className="mt-4 text-sm text-ink-3">Free for public repos. No sign-up. Your code is read, never run.</p>
        </div>
        <div className="min-w-0">
          {board === null ? (
            <div className="board h-[360px] animate-pulse" />
          ) : (
            <DeparturesBoard rows={board} title="Departures" subtitle={stats ? `${stats.retirements_tracked} retirements tracked across ${stats.sources} vendor pages` : undefined} compact />
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------ what a finding looks like */}
      <section className="border-y border-line bg-panel">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
          <div>
            <h2 className="text-[1.9rem] leading-tight font-semibold tracking-tight">Every finding comes with proof.</h2>
            <p className="mt-4 max-w-[30rem] leading-relaxed text-ink-2">
              Defuse doesn&apos;t guess. Each retirement is backed by a quote from the vendor&apos;s own documentation, and each finding points to the file
              and line in your repo. Check it in seconds, fix it in minutes.
            </p>
            <ul className="mt-6 space-y-3 text-[15px] text-ink-2">
              <li className="flex gap-3">
                <FileWarning className="mt-0.5 h-5 w-5 shrink-0 text-red" aria-hidden />
                <span>
                  <strong className="font-semibold text-ink">Will break:</strong> retired models, runtimes and CI actions, including models that are silently rerouted to something else.
                </span>
              </li>
              <li className="flex gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-orange" aria-hidden />
                <span>
                  <strong className="font-semibold text-ink">Can get you hacked:</strong> only the vulnerabilities that are exploited in the wild or imported by your code. In our tests,
                  87% of dependency alerts pointed at packages the code never imports.
                </span>
              </li>
            </ul>
          </div>

          {/* a real finding from a real repo */}
          <figure className="rounded-xl border border-line bg-bg p-1.5">
            <div className="rounded-lg border border-line bg-panel p-5">
              <div className="flex flex-wrap items-center gap-2">
                <StateChip state="exploded" />
                <span className="text-xs text-ink-3">Anthropic · shut down 15 Jun 2026</span>
              </div>
              <p className="mt-3 font-semibold">claude-opus-4-20250514 was shut down by Anthropic</p>
              <div className="mt-3 overflow-hidden rounded-lg border border-line">
                <div className="border-b border-line bg-line-2 px-3 py-1.5 font-mono text-xs text-ink-2">.github/workflows/claude.yml : 51</div>
                <pre className="overflow-x-auto bg-panel px-3 py-2.5 font-mono text-[13px] leading-relaxed">
                  <span className="text-ink-3">50 </span>  with:{"\n"}
                  <span className="text-ink-3">51 </span>    model: <span className="rounded bg-red-tint px-1 text-red">&quot;claude-opus-4-20250514&quot;</span>
                  {"\n"}
                  <span className="text-ink-3">52 </span>    fallback_model: <span className="rounded bg-red-tint px-1 text-red">&quot;claude-3-5-sonnet-20241022&quot;</span>
                </pre>
              </div>
              <blockquote className="mt-3 border-l-2 border-line pl-3 text-sm text-ink-2">
                Retired models in Anthropic&apos;s deprecation table, with the date requests stopped working.
              </blockquote>
              <p className="mt-3 text-sm">
                <span className="font-semibold">Fix:</span> switch to a current Claude model.
              </p>
            </div>
            <figcaption className="px-3 pt-2 pb-1 text-xs text-ink-3">From a scan of browser-use/browser-use (123k stars).</figcaption>
          </figure>
        </div>
      </section>

      {/* ------------------------------------------------------------ how it works */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-[1.9rem] font-semibold tracking-tight">How a scan works</h2>
        <ol className="mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
          {[
            ["Read the vendors", "Every day, Defuse reads the official retirement pages of OpenAI, Anthropic, Google, AWS, Mistral, GitHub and more with Olostep, and keeps a verified list of what retires when."],
            ["Read your repo", "It reads your code, config, CI workflows and lockfiles. Nothing is installed or executed, and the snapshot is deleted after the scan."],
            ["Match and explain", "Agents match retirements to exact lines, check dependencies against OSV, CISA and EPSS, and tell you what to change."],
          ].map(([t, d], i) => (
            <li key={t} className="bg-panel p-6">
              <span className="font-board text-2xl font-semibold text-ink-3">{i + 1}</span>
              <h3 className="mt-2 font-semibold">{t}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ------------------------------------------------------------ after the scan */}
      <section className="mx-auto max-w-6xl px-4 pb-8 sm:px-6">
        <h2 className="text-[1.9rem] font-semibold tracking-tight">Keep it defused</h2>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {[
            { icon: Bell, t: "Watch a repo", d: "Defuse re-scans daily and pings Slack, Google Chat or your webhook only when something new appears.", href: "/developers#watches", cta: "Set up a watch" },
            { icon: Bot, t: "Ask Copilot", d: "An agent that searches the live web, reads changelogs and checks packages for you, with sources.", href: "/copilot", cta: "Open Copilot" },
            { icon: Braces, t: "Use the API", d: "Run scans from CI, query the retirement dataset, and plug Defuse into your own tools.", href: "/developers", cta: "Read the docs" },
          ].map(({ icon: Icon, t, d, href, cta }) => (
            <div key={t}>
              <Icon className="h-5 w-5 text-ink" aria-hidden />
              <h3 className="mt-3 font-semibold">{t}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{d}</p>
              <Link href={href} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-blue hover:underline">
                {cta}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ live numbers + recent scans */}
      {(stats?.repos ?? 0) >= 20 && (
        <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            {stats && (
              <dl className="grid grid-cols-2 gap-px self-start overflow-hidden rounded-xl border border-line bg-line">
                {[
                  [compact(stats.retirements_tracked), "retirements tracked"],
                  [compact(stats.repos), "repos scanned"],
                  [compact(stats.time_bombs_found), "time bombs found"],
                  [compact(stats.exploited_found), "exploited vulnerabilities found"],
                ].map(([n, l]) => (
                  <div key={l} className="bg-panel p-5">
                    <dt className="text-sm text-ink-3">{l}</dt>
                    <dd className="mt-1 text-3xl font-semibold tracking-tight">{n}</dd>
                  </div>
                ))}
              </dl>
            )}
            {recent.length > 0 && (
              <div>
                <h2 className="text-lg font-semibold">Recently scanned</h2>
                <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
                  {recent.map((s) => (
                    <li key={s.id}>
                      <Link href={`/scan/${s.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-bg">
                        <span className="min-w-0">
                          <span className="block truncate font-mono text-sm">{s.repo.full_name}</span>
                          <span className="block truncate text-sm text-ink-3">{s.summary.headline}</span>
                        </span>
                        <Grade grade={s.summary.grade} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ closing CTA */}
      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <div className="board flex flex-col gap-6 p-8 sm:p-10 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">What&apos;s ticking in your repo?</h2>
            <p className="mt-2 text-[#aab1bd]">One scan takes under a minute.</p>
          </div>
          <div className="w-full max-w-md">
            <RepoInput size="md" showExamples={false} />
          </div>
        </div>
      </section>
    </>
  );
}

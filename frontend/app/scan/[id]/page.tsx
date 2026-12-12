"use client";

import { Check, GitCommitHorizontal, RefreshCw, Star } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgentDesk, useScanEvents } from "@/components/AgentFeed";
import { AgentPanel, type AgentHandle } from "@/components/AgentChat";
import { FindingRow, plainTitle } from "@/components/FindingRow";
import { Grade } from "@/components/Grade";
import { Button, Notice, Spinner } from "@/components/ui";
import { api, compact, fmtDate, timeAgo, type Finding, type Scan } from "@/lib/api";

export default function ScanPage() {
  const { id } = useParams<{ id: string }>();
  const [scan, setScan] = useState<Scan | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<Scan>(`/api/scans/${id}`)
      .then(setScan)
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load this scan."));
  }, [id]);
  useEffect(load, [load]);
  const live = !!scan && (scan.status === "queued" || scan.status === "running");
  useEffect(() => {
    if (scan?.status !== "queued") return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [scan?.status, load]);
  const events = useScanEvents(id, live, load);
  useEffect(() => {
    if (scan?.repo) document.title = `${scan.repo.full_name} · Defuse`;
  }, [scan?.repo]);

  if (error)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Notice tone="error">{error}</Notice>
      </div>
    );
  if (!scan)
    return (
      <div className="flex justify-center py-32 text-ink-3">
        <Spinner />
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 pb-8 sm:px-6">
      {live && (
        <section>
          <p className="text-sm text-ink-3">{scan.status === "queued" ? "In line" : "Scanning"}</p>
          <h1 className="display mt-1 text-[2rem] font-semibold break-all sm:text-[2.6rem]">{scan.repo.full_name}</h1>
          {scan.status === "queued" && !!scan.queue_ahead && (
            <p className="mt-1 text-sm text-ink-3">
              {scan.queue_ahead} scan{scan.queue_ahead === 1 ? "" : "s"} ahead of you
            </p>
          )}
          <div className="mt-8">
            <AgentDesk events={events} />
          </div>
        </section>
      )}
      {scan.status === "failed" && <Failed scan={scan} />}
      {scan.status === "done" && <Report scan={scan} />}
    </div>
  );
}

function Failed({ scan }: { scan: Scan }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <section className="mx-auto max-w-xl py-16 text-center">
      <h1 className="display text-3xl font-semibold">We couldn&apos;t scan {scan.repo.full_name}</h1>
      <p className="mt-3 text-ink-2">{scan.error || "Something went wrong."}</p>
      <Button
        className="mt-6"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          const r = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: scan.repo.full_name, fresh: true }) });
          router.push(`/scan/${r.id}`);
        }}
      >
        <RefreshCw className="h-4 w-4" /> Try again
      </Button>
    </section>
  );
}

const URGENT_SECURITY = (f: Finding) => ["exploited", "reachable"].includes(f.state) || (f.state === "imported" && ["critical", "high"].includes(f.severity));

function Report({ scan }: { scan: Scan }) {
  const router = useRouter();
  const agent = useRef<AgentHandle>(null);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const s = scan.summary;
  const repo = scan.repo.full_name;
  const { urgent, later } = useMemo(() => {
    const all = scan.findings || [];
    const isUrgent = (f: Finding) => (f.category === "break" ? f.details.scope === "prod" && !!f.details.hardcoded : URGENT_SECURITY(f));
    const u = all.filter(isUrgent).sort((a, b) => sevRank(b) - sevRank(a));
    return { urgent: u, later: all.filter((f) => !isUrgent(f)) };
  }, [scan.findings]);
  const breaks = urgent.filter((f) => f.category === "break").length;
  const sec = urgent.length - breaks;

  const intro =
    urgent.length === 0
      ? `I scanned **${repo}** (${scan.stats.files?.toLocaleString() ?? "all"} files). Nothing urgent: no retired API is set in production code and no dependency you use is being exploited. Ask me anything about the lower-priority items.`
      : `I scanned **${repo}** and found **${urgent.length} thing${urgent.length === 1 ? "" : "s"} to fix**${breaks && sec ? `: ${breaks} that will break and ${sec} security risk${sec === 1 ? "" : "s"}` : ""}. Click **Explain** on any of them and I'll walk you through why it matters and how to fix it, or ask me directly.`;
  const top = urgent[0];
  const suggestions = top
    ? ["What should I fix first, and why?", `Explain: ${plainTitle(top).slice(0, 60)}`, "Write the patch for the most urgent issue"]
    : ["Is anything here worth fixing now?", "What would you upgrade first?"];

  const explain = (f: Finding) => {
    agent.current?.ask(`Explain this finding: ${plainTitle(f)}${f.locations[0] ? ` (${f.locations[0].path}:${f.locations[0].line})` : ""}. Why does it matter and how do I fix it?`, f.id);
    if (window.innerWidth < 1024) document.getElementById("agent")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <>
      <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <Grade grade={s.grade} size="lg" />
          <div className="min-w-0">
            <a href={scan.repo.url} target="_blank" rel="noreferrer" className="text-sm text-ink-3 hover:text-ink">
              {repo}
            </a>
            <h1 className="display mt-1 text-[1.8rem] font-semibold text-balance sm:text-[2.3rem]">{s.headline}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
              {scan.repo.stars > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5" aria-hidden /> {compact(scan.repo.stars)}
                </span>
              )}
              {scan.commit_sha && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden /> {scan.commit_sha.slice(0, 7)}
                </span>
              )}
              {scan.finished_at && <span>Scanned {timeAgo(scan.finished_at)}</span>}
              {s.next_bomb && (
                <span>
                  Next shutdown: <span className="text-ink-2">{s.next_bomb.identifier}</span> on {fmtDate(s.next_bomb.date)}
                </span>
              )}
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          busy={busy}
          className="shrink-0 self-start"
          onClick={async () => {
            setBusy(true);
            const r = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo, fresh: true }) });
            router.push(`/scan/${r.id}`);
          }}
        >
          <RefreshCw className="h-4 w-4" /> Re-scan
        </Button>
      </header>

      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          <section className="rounded-[24px] bg-panel px-4 py-2 shadow-[0_0_0_1px_var(--color-line)] sm:px-6">
            <h2 className="flex items-baseline justify-between gap-3 border-b border-line py-4">
              <span className="text-lg font-semibold">Fix these first</span>
              <span className="text-sm text-ink-3">{urgent.length}</span>
            </h2>
            {urgent.length === 0 ? (
              <p className="flex items-center gap-2 py-6 text-[15px] text-green">
                <Check className="h-4 w-4" /> Nothing urgent. Nice.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {(showAll ? urgent : urgent.slice(0, 5)).map((f, i) => (
                    <FindingRow key={f.id} f={f} repo={repo} sha={scan.commit_sha} onExplain={explain} defaultOpen={i === 0} />
                  ))}
                </ul>
                {urgent.length > 5 && (
                  <button onClick={() => setShowAll(!showAll)} className="w-full border-t border-line py-3.5 text-sm font-semibold text-ink-2 hover:text-ink">
                    {showAll ? "Show fewer" : `Show ${urgent.length - 5} more`}
                  </button>
                )}
              </>
            )}
          </section>

          {later.length > 0 && (
            <details className="group rounded-[24px] bg-panel px-4 shadow-[0_0_0_1px_var(--color-line)] sm:px-6">
              <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-4">
                <span>
                  <span className="text-lg font-semibold">Lower priority</span>
                  <span className="mt-0.5 block text-sm text-ink-3">In tests or model lists, or dependencies your code doesn&apos;t call</span>
                </span>
                <span className="text-sm text-ink-3">{later.length}</span>
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                {later.map((f) => (
                  <FindingRow key={f.id} f={f} repo={repo} sha={scan.commit_sha} onExplain={explain} />
                ))}
              </ul>
            </details>
          )}
        </div>

        <aside id="agent" className="h-[70vh] lg:sticky lg:top-24 lg:h-[calc(100dvh-8rem)]">
          <AgentPanel ref={agent} scanId={scan.id} intro={intro} suggestions={suggestions} />
        </aside>
      </div>
    </>
  );
}

function sevRank(f: Finding) {
  const st: Record<string, number> = { exploited: 60, exploded: 50, reachable: 45, rerouted: 40, imported: 30, unsupported: 25, ticking: 20 };
  const sv: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
  return (st[f.state] ?? 0) + (sv[f.severity] ?? 0);
}

"use client";

import { Bot, GitCommitHorizontal, RefreshCw, Share2, Star } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AgentDesk, useScanEvents } from "@/components/AgentFeed";
import { Flaps } from "@/components/Board";
import { Grade } from "@/components/Grade";
import { BreakCard, CopyField, SecurityCard, WatchForm } from "@/components/Report";
import { Button, ButtonLink, cx, Notice, Spinner } from "@/components/ui";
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <RepoHeader scan={scan} />
      {live && (
        <section className="mt-8">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
            <Spinner className="text-ink-3" /> Scanning {scan.repo.full_name}
          </h2>
          <AgentDesk events={events} />
        </section>
      )}
      {scan.status === "failed" && <Failed scan={scan} events={events} />}
      {scan.status === "done" && <Report scan={scan} />}
    </div>
  );
}

function RepoHeader({ scan }: { scan: Scan }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <a href={scan.repo.url} target="_blank" rel="noreferrer" className="font-mono text-2xl font-medium tracking-tight break-all hover:underline sm:text-[1.7rem]">
          {scan.repo.full_name}
        </a>
        {scan.repo.description && <p className="mt-1 line-clamp-2 max-w-2xl text-ink-2">{scan.repo.description}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-3">
          {scan.repo.stars > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star className="h-3.5 w-3.5" aria-hidden /> {compact(scan.repo.stars)}
            </span>
          )}
          {scan.commit_sha && (
            <a href={`${scan.repo.url}/commit/${scan.commit_sha}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono hover:text-ink">
              <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden /> {scan.commit_sha.slice(0, 7)}
            </a>
          )}
          {scan.finished_at && <span>Scanned {timeAgo(scan.finished_at)}</span>}
          {scan.stats.seconds && <span>in {scan.stats.seconds}s</span>}
          {scan.previous_scan && scan.diff && (
            <Link href={`/scan/${scan.previous_scan.id}`} className="hover:text-ink">
              Since last scan: {scan.diff.new} new, {scan.diff.resolved} resolved
            </Link>
          )}
        </p>
      </div>
      {scan.status === "done" && (
        <Button
          variant="secondary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            const r = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: scan.repo.full_name, fresh: true }) });
            router.push(`/scan/${r.id}`);
          }}
        >
          <RefreshCw className="h-4 w-4" /> Re-scan
        </Button>
      )}
    </header>
  );
}

function Failed({ scan, events }: { scan: Scan; events: ReturnType<typeof useScanEvents> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <section className="mt-8 space-y-4">
      <Notice tone="error">{scan.error || "The scan failed."}</Notice>
      {events.length > 0 && <AgentDesk events={events} failed />}
      <Button
        busy={busy}
        onClick={async () => {
          setBusy(true);
          const r = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: scan.repo.full_name }) });
          router.push(`/scan/${r.id}`);
        }}
      >
        <RefreshCw className="h-4 w-4" /> Try again
      </Button>
    </section>
  );
}

function Report({ scan }: { scan: Scan }) {
  const s = scan.summary;
  const findings = useMemo(() => scan.findings || [], [scan.findings]);
  const breaks = findings.filter((f) => f.category === "break");
  const prodBreaks = breaks.filter((f) => f.details.scope === "prod");
  const hardBreaks = prodBreaks.filter((f) => f.details.hardcoded);
  const mentionBreaks = prodBreaks.filter((f) => !f.details.hardcoded);
  const otherBreaks = breaks.filter((f) => f.details.scope !== "prod");
  const sec = findings.filter((f) => f.category === "security");
  const secUrgent = sec.filter((f) => ["exploited", "reachable"].includes(f.state) || (f.state === "imported" && ["critical", "high"].includes(f.severity)));
  const secRest = sec.filter((f) => !secUrgent.includes(f));
  const [tab, setTab] = useState<"break" | "security">(prodBreaks.length || !secUrgent.length ? "break" : "security");
  const repo = scan.repo.full_name;
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        {/* verdict */}
        <section className="board p-6 sm:p-7">
          <div className="flex items-start gap-5">
            <Grade grade={s.grade} size="lg" />
            <div className="min-w-0">
              <p className="text-sm text-[#8b93a1]">Verdict</p>
              <h1 className="mt-0.5 text-xl font-semibold text-white sm:text-2xl">{s.headline}</h1>
            </div>
          </div>
          {(s.next_bomb || s.first_exploded) && (
            <div className="mt-6 flex flex-col gap-5 border-t border-white/10 pt-5 sm:flex-row sm:items-end sm:gap-10">
              {s.first_exploded && (
                <div>
                  <p className="mb-2 text-xs text-[#8b93a1]">Already went off</p>
                  <Flaps text={s.first_exploded.identifier} width={Math.min(26, s.first_exploded.identifier.length)} className="text-[15px] sm:text-[19px] status-departed" />
                  <p className="mt-1.5 text-xs text-[#8b93a1]">
                    {s.first_exploded.vendor} · {fmtDate(s.first_exploded.date)}
                  </p>
                </div>
              )}
              {s.next_bomb && (
                <div>
                  <p className="mb-2 text-xs text-[#8b93a1]">Next one goes off in</p>
                  <span className="inline-flex items-end gap-2">
                    <Flaps text={String(s.next_bomb.days_left)} width={String(s.next_bomb.days_left).length} className="text-[30px] sm:text-[38px]" />
                    <span className="pb-1 font-board text-lg text-amber">days</span>
                  </span>
                  <p className="mt-1.5 text-xs text-[#8b93a1]">
                    {s.next_bomb.identifier} · {s.next_bomb.vendor} · {fmtDate(s.next_bomb.date)}
                  </p>
                </div>
              )}
            </div>
          )}
          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-white/10 sm:grid-cols-4">
            {[
              [prodBreaks.length, "will break", "text-white"],
              [s.exploited || 0, "exploited in the wild", s.exploited ? "text-[#ff6b5e]" : "text-white"],
              [s.reachable || 0, "called by your code", s.reachable ? "text-amber" : "text-white"],
              [s.not_reachable || 0, "alerts you can skip", "text-[#8fd3a8]"],
            ].map(([n, l, c]) => (
              <div key={l as string} className="bg-board px-4 py-3">
                <dd className={cx("font-board text-3xl font-semibold", c as string)}>{n}</dd>
                <dt className="text-xs text-[#8b93a1]">{l}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* tabs */}
        <div role="tablist" className="mt-8 flex gap-6 border-b border-line">
          {[
            ["break", "Will break", prodBreaks.length],
            ["security", "Can get you hacked", secUrgent.length],
          ].map(([k, label, n]) => (
            <button
              key={k as string}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k as "break" | "security")}
              className={cx("-mb-px border-b-2 pb-3 text-[15px] font-semibold", tab === k ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink-2")}
            >
              {label as string} <span className="ml-1 rounded-md bg-line-2 px-1.5 py-0.5 text-xs text-ink-2">{n as number}</span>
            </button>
          ))}
        </div>

        {tab === "break" && (
          <section className="mt-5 space-y-4">
            {prodBreaks.length === 0 && (
              <Empty
                title="Nothing in your production code is retiring"
                body={`We checked ${scan.stats.files?.toLocaleString() ?? "every"} files against ${scan.stats.deprecations_checked ?? "all"} retirements from AI providers, AWS Lambda and GitHub Actions.`}
              />
            )}
            {hardBreaks.map((f) => (
              <BreakCard key={f.id} f={f} repo={repo} sha={scan.commit_sha} />
            ))}
            {mentionBreaks.length > 0 && (
              <Collapsed
                open={hardBreaks.length === 0}
                title={`${mentionBreaks.length} more mentioned in production code`}
                note="These IDs appear in lists, lookups or menus rather than as a default. They break when a user or config selects them."
                items={mentionBreaks}
                repo={repo}
                sha={scan.commit_sha}
              />
            )}
            {otherBreaks.length > 0 && (
              <Collapsed
                title={`${otherBreaks.length} more in tests and examples`}
                note="Lower priority: these don't run in production, but tests and examples break too."
                items={otherBreaks}
                repo={repo}
                sha={scan.commit_sha}
              />
            )}
          </section>
        )}

        {tab === "security" && (
          <section className="mt-5 space-y-4">
            {sec.length === 0 && (
              <Empty
                title={scan.stats.packages ? "No known vulnerabilities in your dependencies" : "No lockfiles found"}
                body={
                  scan.stats.packages
                    ? `We checked ${scan.stats.packages.toLocaleString()} package versions against OSV.dev, CISA's exploited list and EPSS.`
                    : "Commit a lockfile (package-lock.json, poetry.lock, uv.lock, go.mod…) so Defuse can check exact versions."
                }
              />
            )}
            {sec.length > 0 && secUrgent.length === 0 && (
              <Empty title="Nothing urgent" body="None of your vulnerable dependencies are exploited in the wild or called by your code. Details are below." />
            )}
            {secUrgent.map((f) => (
              <SecurityCard key={f.id} f={f} repo={repo} sha={scan.commit_sha} />
            ))}
            {secRest.length > 0 && (
              <details className="group rounded-xl border border-line bg-panel">
                <summary className="cursor-pointer list-none px-5 py-4">
                  <span className="font-semibold">{secRest.length} lower-priority packages</span>
                  <span className="mt-0.5 block text-sm text-ink-2">
                    Imported but not risky in how you use them, or not imported by your code at all (they come in through other packages). Worth upgrading
                    when convenient.
                  </span>
                </summary>
                <div className="space-y-3 border-t border-line p-4">
                  {secRest.map((f) => (
                    <SecurityCard key={f.id} f={f} repo={repo} sha={scan.commit_sha} />
                  ))}
                </div>
              </details>
            )}
          </section>
        )}
      </div>

      {/* sidebar */}
      <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
        <Panel title="Ask about this report">
          <p className="text-sm text-ink-2">Copilot can explain a finding, find the migration guide, or check if a fix is safe.</p>
          <ButtonLink href={`/copilot?scan=${scan.id}`} className="mt-3 w-full">
            <Bot className="h-4 w-4" /> Open Copilot
          </ButtonLink>
        </Panel>
        <Panel title="Get alerts">
          <p className="mb-3 text-sm text-ink-2">We re-scan daily and message you only when something new appears.</p>
          <WatchForm repo={repo} />
        </Panel>
        <Panel title="Share">
          <div className="space-y-3">
            <CopyField label="Report link" value={`${origin}/scan/${scan.id}`} />
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/badge/${repo}.svg`} alt="Defuse badge" className="mb-2 h-5" />
              <CopyField label="README badge" value={`[![Defuse](${origin}/api/badge/${repo}.svg)](${origin}/scan/${scan.id})`} />
            </div>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${repo}: ${s.headline}. Scanned with Defuse`)}&url=${encodeURIComponent(`${origin}/scan/${scan.id}`)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue hover:underline"
            >
              <Share2 className="h-3.5 w-3.5" /> Post on X
            </a>
          </div>
        </Panel>
        <Panel title="What we checked">
          <dl className="space-y-1.5 text-sm">
            <Row k="Files read" v={scan.stats.files?.toLocaleString()} />
            <Row k="Lockfiles" v={String(scan.stats.manifests?.length ?? 0)} />
            <Row k="Package versions" v={scan.stats.packages?.toLocaleString()} />
            <Row k="Ecosystems" v={scan.stats.ecosystems?.join(", ") || "—"} />
            <Row k="Retirements checked" v={scan.stats.deprecations_checked?.toLocaleString()} />
          </dl>
          <Link href="/retirements" className="mt-3 inline-block text-sm font-semibold text-blue hover:underline">
            Browse the retirement list
          </Link>
        </Panel>
      </aside>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ k, v }: { k: string; v?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-3">{k}</dt>
      <dd className="text-right text-ink">{v ?? "—"}</dd>
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-panel px-5 py-6">
      <p className="font-semibold text-green">{title}</p>
      <p className="mt-1 text-sm text-ink-2">{body}</p>
    </div>
  );
}

function Collapsed({ title, note, items, repo, sha, open = false }: { title: string; note: string; items: Finding[]; repo: string; sha: string; open?: boolean }) {
  return (
    <details className="rounded-xl border border-line bg-panel" open={open}>
      <summary className="cursor-pointer list-none px-5 py-4 font-semibold">
        {title}
        <span className="mt-0.5 block text-sm font-normal text-ink-2">{note}</span>
      </summary>
      <div className="space-y-3 border-t border-line p-4">
        {items.map((f) => (
          <BreakCard key={f.id} f={f} repo={repo} sha={sha} />
        ))}
      </div>
    </details>
  );
}

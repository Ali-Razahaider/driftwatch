"use client";

import { Check, RefreshCw, Search, X } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useScanEvents } from "@/components/AgentFeed";
import { FindingDetail, FindingList, name, shortTitle } from "@/components/scan/Findings";
import { LiveScan } from "@/components/scan/LiveScan";
import { Summary } from "@/components/scan/Summary";
import { MonitorPanel } from "@/components/MonitorPanel";
import { Button, Notice, Spinner } from "@/components/ui";
import { api, type Finding, type Scan } from "@/lib/api";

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
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [scan?.status, load]);
  const events = useScanEvents(id, live, load);
  useEffect(() => {
    if (scan?.repo) document.title = `${scan.repo.full_name} · Driftwatch`;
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
    <div className="mx-auto max-w-6xl px-4 pt-10 pb-8 sm:px-6 sm:pt-14">
      {live && <LiveScan repo={scan.repo.full_name} events={events} queued={scan.status === "queued"} ahead={scan.queue_ahead} />}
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

const RANK: Record<string, number> = { exploited: 60, exploded: 50, reachable: 45, rerouted: 40, imported: 30, unsupported: 25, ticking: 20 };
const SEV: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
const isUrgent = (f: Finding) =>
  f.category === "break"
    ? f.details.scope === "prod" && !!f.details.hardcoded
    : ["exploited", "reachable"].includes(f.state) || (f.state === "imported" && ["critical", "high"].includes(f.severity));

function Report({ scan }: { scan: Scan }) {
  const router = useRouter();
  const [rescanning, setRescanning] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "break" | "security">("all");
  const [rescanError, setRescanError] = useState("");
  const { urgent, later } = useMemo(() => {
    const all = scan.findings || [];
    const score = (f: Finding) => (RANK[f.state] ?? 0) + (SEV[f.severity] ?? 0);
    return {
      urgent: all.filter(isUrgent).sort((a, b) => score(b) - score(a)),
      later: all.filter((f) => !isUrgent(f)).sort((a, b) => score(b) - score(a)),
    };
  }, [scan.findings]);
  const [selected, setSelected] = useState<Finding | null>(urgent[0] ?? later[0] ?? null);
  const breakCount = urgent.filter((f) => f.category === "break" && f.state !== "ignored").length;

  const matches = (f: Finding) => (filter === "all" || f.category === filter) &&
    `${name(f)} ${shortTitle(f)} ${f.identifier} ${f.severity}`.toLowerCase().includes(query.trim().toLowerCase());
  const visibleUrgent = urgent.filter(matches);
  const visibleLater = later.filter(matches);
  const visible = [...visibleUrgent, ...visibleLater];
  const active = visible.find((f) => f.id === selected?.id) ?? visible[0] ?? null;

  useEffect(() => {
    const order = visible;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.altKey || e.ctrlKey || e.metaKey || (t && (t.closest("input, textarea, button, a, select, [contenteditable=true]")))) return;
      const down = e.key === "ArrowDown" || e.key === "j";
      const up = e.key === "ArrowUp" || e.key === "k";
      if (!down && !up) return;
      e.preventDefault();
      setSelected((cur) => {
        const i = order.findIndex((f) => f.id === (cur?.id ?? active?.id));
        const next = order[Math.max(0, Math.min(order.length - 1, i + (down ? 1 : -1)))];
        setTimeout(() => document.getElementById(`f-${next?.id}`)?.scrollIntoView({ block: "nearest" }), 0);
        return next ?? cur;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, active?.id]);

  const select = (f: Finding) => {
    setSelected(f);
    if (window.innerWidth < 1024) setTimeout(() => document.getElementById("detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const rescan = async () => {
    setRescanning(true);
    setRescanError("");
    try {
      const r = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: scan.repo.full_name, fresh: true }) });
      router.push(`/scan/${r.id}`);
    } catch (e) {
      setRescanError(e instanceof Error ? e.message : "Couldn't start a new scan. Please try again.");
      setRescanning(false);
    }
  };

  return (
    <>
      <Summary scan={scan} breakCount={breakCount} onRescan={rescan} rescanning={rescanning} />

      {rescanError && <div className="mt-4" role="alert"><Notice tone="error">{rescanError}</Notice></div>}
      {(scan.findings?.length ?? 0) > 0 && (
        <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-line bg-panel p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1" aria-label="Filter findings">
            {([['all', 'All findings'], ['break', 'Breaking changes'], ['security', 'Security']] as const).map(([value, label]) => (
              <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${filter === value ? 'bg-ink text-white shadow-sm' : 'text-ink-2 hover:bg-bg'}`}>
                {label} <span className="ml-1.5 opacity-65">{(scan.findings || []).filter((f) => value === 'all' || f.category === value).length}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-line bg-bg px-3 sm:w-64">
            <Search className="h-4 w-4 shrink-0 text-ink-3" aria-hidden />
            <input aria-label="Search findings" placeholder="Search findings…" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none" />
            {query && <button aria-label="Clear search" onClick={() => setQuery('')} className="rounded p-1 text-ink-2 hover:bg-line"><X className="h-4 w-4" /></button>}
          </div>
        </div>
      )}
      {urgent.length === 0 && later.length === 0 ? (
        <div className="mt-10 rounded-[28px] bg-panel p-10 text-center shadow-[0_0_0_1px_var(--color-line)]">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-tint text-green">
            <Check className="h-6 w-6" />
          </span>
          <h2 className="display mt-4 text-2xl">Nothing on the watch list</h2>
          <p className="mt-2 text-ink-2">
            No retired models, rejected parameters, end-of-life runtimes or exploitable dependencies in {scan.stats.files?.toLocaleString()} files. Monitoring keeps it that way.
          </p>
          <div className="mx-auto mt-6 max-w-md text-left">
            <MonitorPanel repo={scan.repo.full_name} />
          </div>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-8">
          <aside className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
            <div className="space-y-6">
              <MonitorPanel repo={scan.repo.full_name} compact />
              <p className="px-3 text-xs font-medium uppercase tracking-widest text-ink-3" role="status">{visible.length} of {urgent.length + later.length} findings</p>
              {urgent.length === 0 && (
                <p className="flex items-center gap-2 rounded-2xl bg-green-tint px-4 py-3 text-sm font-medium text-green">
                  <Check className="h-4 w-4" /> Nothing urgent
                </p>
              )}
              <FindingList title="Will break" hint="Production code, on a vendor's schedule" tone="signal" items={visibleUrgent.filter((f) => f.category === "break")} selected={active?.id} onSelect={select} />
              <FindingList title="Can be exploited" hint="Exploited in the wild, or reached by your code" tone="breach" items={visibleUrgent.filter((f) => f.category !== "break")} selected={active?.id} onSelect={select} />
              <p className="hidden px-3 text-[12px] text-ink-3 lg:block">
                Tip: use <kbd className="rounded bg-line-2 px-1 font-mono">↑</kbd> <kbd className="rounded bg-line-2 px-1 font-mono">↓</kbd> to move between findings
              </p>
              <FindingList
                title="Lower priority"
                hint="Tests, examples, model lists, and dependencies your code doesn't call"
                items={visibleLater}
                selected={active?.id}
                onSelect={select}
              />
            </div>
          </aside>
          <div id="detail" className="min-w-0 scroll-mt-24 rounded-[28px] bg-panel/60 p-5 shadow-[0_0_0_1px_var(--color-line)] sm:p-8">
            {active ? (
              <FindingDetail key={active.id} f={active} repo={scan.repo.full_name} sha={scan.commit_sha} scanId={scan.id} />
            ) : (
              <div className="py-16 text-center">
                <Search className="mx-auto h-8 w-8 text-ink-3" aria-hidden />
                <h2 className="mt-4 text-xl font-semibold">No matching findings</h2>
                <p className="mt-2 text-sm text-ink-2">Try another search or view all categories.</p>
                <Button variant="secondary" className="mt-5" onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

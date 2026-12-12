"use client";

import { useEffect, useState } from "react";
import { cx, Spinner } from "@/components/ui";
import { api, PLATFORM_LABEL, timeAgo } from "@/lib/api";

type Status = {
  services: Record<string, string>;
  workers: string[];
  queues: Record<string, number>;
  scans_24h: { done: number; failed: number; p50_seconds: number | null; p90_seconds: number | null };
  olostep_24h: { calls: number; credits: number };
  llm_calls_24h: number;
  sources: { vendor: string; platform: string; title: string; url: string; items: number; fetched_at: string | null; changed_at: string | null; error: boolean }[];
};

const EXPECTED_WORKERS = ["scan", "bulk", "web", "llm"];

export default function StatusPage() {
  const [s, setS] = useState<Status | null>(null);
  useEffect(() => {
    document.title = "Status · Defuse";
    const load = () => api<Status>("/api/status").then(setS).catch(() => {});
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  if (!s)
    return (
      <div className="flex justify-center py-32 text-ink-3">
        <Spinner />
      </div>
    );
  const allOk = Object.values(s.services).every((v) => v === "ok") && EXPECTED_WORKERS.every((w) => s.workers.includes(w));
  return (
    <div className="mx-auto max-w-4xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
      <div className={cx("rounded-2xl border p-6", allOk ? "border-green/25 bg-green-tint" : "border-orange/25 bg-orange-tint")}>
        <h1 className={cx("text-xl font-semibold", allOk ? "text-green" : "text-orange")}>{allOk ? "All systems operational" : "Degraded: some components are down"}</h1>
        <p className="mt-1 text-sm text-ink-2">Refreshes every 15 seconds.</p>
      </div>

      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        <Card title="Components">
          {[
            ["API", s.services.api],
            ["Database", s.services.database],
            ["Redis", s.services.redis],
            ...EXPECTED_WORKERS.map((w) => [`Worker: ${w}`, s.workers.includes(w) ? "ok" : "down"]),
          ].map(([k, v]) => (
            <Row key={k} k={k} v={<Dot ok={v === "ok"} label={v === "ok" ? "Operational" : "Down"} />} />
          ))}
        </Card>
        <Card title="Last 24 hours">
          <Row k="Scans completed" v={s.scans_24h.done} />
          <Row k="Scans failed" v={s.scans_24h.failed} />
          <Row k="Median scan time" v={s.scans_24h.p50_seconds ? `${s.scans_24h.p50_seconds}s` : "—"} />
          <Row k="90th percentile" v={s.scans_24h.p90_seconds ? `${s.scans_24h.p90_seconds}s` : "—"} />
          <Row k="Olostep requests" v={`${s.olostep_24h.calls} (${s.olostep_24h.credits} credits)`} />
          <Row k="AI model calls" v={s.llm_calls_24h} />
          <Row k="Queued (scans / bulk / web / AI)" v={`${s.queues.scan} / ${s.queues.scan_bulk} / ${s.queues.web} / ${s.queues.llm}`} />
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="font-semibold">Vendor sources</h2>
        <p className="mt-1 text-sm text-ink-2">Pages Defuse reads with Olostep to keep the retirement list current.</p>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)] text-sm">
          {s.sources.map((x) => (
            <li key={x.url} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0">
                <a href={x.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                  {x.title}
                </a>
                <span className="ml-2 text-ink-3">{PLATFORM_LABEL[x.platform] || x.platform}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3 text-ink-3">
                <span>{x.items} items</span>
                <span>read {timeAgo(x.fetched_at)}</span>
                <Dot ok={!x.error} label={x.error ? "Error" : "OK"} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)] p-5">
      <h2 className="mb-3 font-semibold">{title}</h2>
      <dl className="space-y-2 text-sm">{children}</dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-2">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}

function Dot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx("h-2 w-2 rounded-full", ok ? "bg-green" : "bg-red")} />
      {label}
    </span>
  );
}

"use client";

import { BellRing, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Feed } from "@/components/landing/Feed";
import { RepoInput } from "@/components/RepoInput";
import { cx, Mark, Spinner, Notice } from "@/components/ui";
import { api } from "@/lib/api";

type Alert = { at: string; headline: string; scan_id: string | null; event: string; findings: { title: string; state: string; severity: string }[] };
type WatchRow = {
  id: string;
  repo: string;
  channel: string;
  target: string;
  deliveries: number;
  last_notified_at: string | null;
  last_error: string | null;
  created_at: string;
  alerts: Alert[];
  latest: { id: string; grade: string; headline: string; finished_at: string | null } | null;
};

const CHANNEL: Record<string, string> = { app: "In Driftwatch", slack: "Slack", gchat: "Google Chat", webhook: "Webhook" };
const GRADE: Record<string, string> = { A: "bg-safe", B: "bg-[#5f9e3a]", C: "bg-signal", D: "bg-orange", F: "bg-breach" };

function ago(iso: string | null) {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export default function MonitorPage() {
  const [rows, setRows] = useState<WatchRow[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    api<WatchRow[]>("/api/watches")
      .then((data) => { setRows(data); setError(""); })
      .catch(() => setError("Couldn’t load your watch. Your monitored repositories are still saved."));
  }, []);
  useEffect(() => {
    load();
    document.title = "Monitor · Driftwatch";
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div className="shell application-surface monitor-surface">
      <p className="flex items-center gap-2 text-[14px] font-medium text-ink-2">
        <span className="h-px w-8 bg-ink-3" /> Monitor
      </p>
      <h1 className="display mt-4 text-[2.6rem] sm:text-[3.6rem]">Your watch.</h1>
      <p className="mt-3 max-w-2xl text-[17px] leading-relaxed text-ink-2">
        Repos you monitor, re-checked daily and within the hour of a new exploit or retirement. Alerts show only what&apos;s new.
      </p>

      {error && <div className="mt-6" role="alert"><Notice tone="error">{error} <button onClick={load} className="ml-2 underline">Try again</button></Notice></div>}
      {rows && rows.length > 0 && <div className="watch-metrics"><div><span>Repositories on watch</span><strong>{new Set(rows.map(w => w.repo)).size}</strong></div><div><span>Alerts delivered</span><strong>{rows.reduce((total, w) => total + w.deliveries, 0)}</strong></div><div><span>Delivery issues</span><strong>{rows.filter(w => w.last_error).length}</strong></div></div>}
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section className="min-w-0">
          {rows === null && !error ? (
            <div className="flex justify-center py-16 text-ink-3">
              <Spinner />
            </div>
          ) : rows?.length === 0 ? (
            <div className="rounded-[20px] bg-panel p-8 ring-1 ring-line">
              <Mark animated className="h-12 w-12" />
              <h2 className="wide mt-5 text-[22px] font-semibold">Nothing on watch yet</h2>
              <p className="mt-2 max-w-md text-[15px] leading-relaxed text-ink-2">
                Scan a repo, then choose <b className="font-semibold text-ink">Keep watching this repo</b> on the report. It takes one click.
              </p>
              <div className="mt-6">
                <RepoInput showExamples={false} />
              </div>
            </div>
          ) : (
            <ul className="space-y-3">
              {rows?.map((w) => (
                <WatchCard key={w.id} w={w} onRemoved={load} />
              ))}
            </ul>
          )}
        </section>
        <section className="min-w-0">
          <p className="mb-3 text-[15px] font-semibold">What changed in the world</p>
          <Feed />
        </section>
      </div>
    </div>
  );
}

function WatchCard({ w, onRemoved }: { w: WatchRow; onRemoved: () => void }) {
  const [busy, setBusy] = useState(false);
  const g = w.latest?.grade;
  const [error, setError] = useState("");
  return (
    <li className="feed-line overflow-hidden rounded-[20px] bg-panel ring-1 ring-line">
      <div className="flex items-start gap-4 p-5">
        <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[18px] font-bold text-white", g ? GRADE[g] ?? "bg-ink-3" : "bg-line text-ink-3")}>
          {g ?? <Spinner className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="truncate font-mono text-[15px] font-medium">{w.repo}</span>
            <span className="inline-flex items-center gap-1 text-[12.5px] text-ink-3">
              <BellRing className="h-3.5 w-3.5" /> {CHANNEL[w.channel] ?? w.channel}
            </span>
          </p>
          <p className="mt-1 text-[14.5px] text-ink-2">{w.latest?.headline ?? "First check in progress…"}</p>
          <p className="mt-1 text-[12.5px] text-ink-3">
            Last checked {ago(w.latest?.finished_at ?? null)} · {w.deliveries} alert{w.deliveries === 1 ? "" : "s"} sent
            {w.last_error && <span className="text-red"> · last delivery failed</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {w.latest && (
            <Link href={`/scan/${w.latest.id}`} className="rounded-lg px-3 py-1.5 text-[13.5px] font-semibold text-blue hover:bg-blue-tint">
              Report
            </Link>
          )}
          <button
            aria-label={`Stop monitoring ${w.repo}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api(`/api/watches/${w.id}`, { method: "DELETE" });
                onRemoved();
              } catch {
                setError("Couldn’t stop monitoring. Please try again.");
              } finally { setBusy(false); }
            }}
            className="rounded-lg p-2 text-ink-3 hover:bg-red-tint hover:text-red"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      {error && <p role="alert" className="px-5 pb-4 text-sm text-red">{error}</p>}
      {w.alerts.filter((a) => a.findings.length).length > 0 && (
        <ul className="divide-y divide-line-2 border-t border-line bg-bg/60 px-5">
          {w.alerts
            .filter((a) => a.findings.length)
            .slice(0, 3)
            .map((a) => (
              <li key={a.at} className="py-3 text-[13.5px]">
                <span className="text-[12px] text-ink-3">{ago(a.at)}</span>
                <ul className="mt-1 space-y-0.5">
                  {a.findings.slice(0, 3).map((f) => (
                    <li key={f.title} className="flex gap-2">
                      <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", f.state === "exploited" || f.state === "rejected" || f.state === "exploded" ? "bg-breach" : "bg-signal")} />
                      <span className="text-ink">{f.title}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
        </ul>
      )}
    </li>
  );
}

"use client";

import { BellOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Grade } from "@/components/Grade";
import { RepoInput } from "@/components/RepoInput";
import { Button, Spinner } from "@/components/ui";
import { api, timeAgo } from "@/lib/api";

type W = {
  id: string;
  repo: string;
  channel: string;
  target: string;
  deliveries: number;
  last_notified_at: string | null;
  last_error: string | null;
  created_at: string;
  latest: { id: string; grade?: string; headline?: string; finished_at: string | null } | null;
};

const CHANNEL: Record<string, string> = { slack: "Slack", gchat: "Google Chat", webhook: "Webhook" };

export default function Watching() {
  const [rows, setRows] = useState<W[] | null>(null);
  const load = () => api<W[]>("/api/watches").then(setRows).catch(() => setRows([]));
  useEffect(() => {
    document.title = "Watching · Defuse";
    load();
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
      <h1 className="display text-[2.6rem] font-semibold sm:text-[3.4rem]">Watching</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-ink-2">
        Defuse re-scans these repos every day and messages you only when something new shows up: a model you use gets a shutdown date, or a dependency you
        import starts being exploited.
      </p>

      {rows === null ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-8 rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)] p-6">
          <p className="font-semibold">You&apos;re not watching any repos yet</p>
          <p className="mt-1 text-sm text-ink-2">Scan a repo, then use &ldquo;Get alerts&rdquo; on its report to connect Slack, Google Chat or a webhook.</p>
          <div className="mt-4 max-w-lg">
            <RepoInput size="md" showExamples={false} />
          </div>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line overflow-hidden rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)]">
          {rows.map((w) => (
            <li key={w.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <Grade grade={w.latest?.grade} />
                <div className="min-w-0">
                  {w.latest ? (
                    <Link href={`/scan/${w.latest.id}`} className="font-mono text-sm hover:underline">
                      {w.repo}
                    </Link>
                  ) : (
                    <span className="font-mono text-sm">{w.repo}</span>
                  )}
                  <p className="truncate text-sm text-ink-2">{w.latest?.headline || "First scan pending"}</p>
                  <p className="text-xs text-ink-3">
                    {CHANNEL[w.channel] || w.channel} · {w.deliveries} alert{w.deliveries === 1 ? "" : "s"} sent
                    {w.last_notified_at && ` · last ${timeAgo(w.last_notified_at)}`}
                    {w.last_error && <span className="text-red"> · last delivery failed</span>}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                onClick={async () => {
                  await api(`/api/watches/${w.id}`, { method: "DELETE" });
                  load();
                }}
              >
                <BellOff className="h-4 w-4" /> Stop watching
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

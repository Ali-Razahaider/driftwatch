"use client";

import { BellRing, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { cx, Spinner } from "./ui";

const CHANNELS = [
  { id: "app", label: "In Driftwatch", hint: "Alerts appear on your Monitor page", placeholder: "" },
  { id: "slack", label: "Slack", hint: "Incoming webhook URL", placeholder: "https://hooks.slack.com/services/…" },
  { id: "gchat", label: "Google Chat", hint: "Space webhook URL", placeholder: "https://chat.googleapis.com/v1/spaces/…" },
  { id: "webhook", label: "Webhook", hint: "Signed with HMAC-SHA256", placeholder: "https://your-service.example.com/driftwatch" },
] as const;

/** Turn a one-off scan into continuous monitoring. */
export function MonitorPanel({ repo, compact = false }: { repo: string; compact?: boolean }) {
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]["id"]>("app");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ secret?: string | null } | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(!compact);
  const c = CHANNELS.find((x) => x.id === channel)!;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ signing_secret?: string | null; test?: string }>("/api/watches", { method: "POST", body: JSON.stringify({ repo, channel, url }) });
      if (r.test && r.test.startsWith("failed")) setError(`Saved, but the test message failed: ${r.test.slice(8)}`);
      setDone({ secret: r.signing_secret });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start monitoring.");
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="feed-line rounded-2xl bg-green-tint p-5 ring-1 ring-green/20">
        <p className="flex items-center gap-2 font-semibold text-green">
          <Check className="h-4 w-4" /> {repo} is on the watch
        </p>
        <p className="mt-1.5 text-[14px] text-ink-2">
          Marshal re-checks it daily and within the hour of new exploits or retirements. You&apos;ll hear only about what&apos;s new.
        </p>
        {done.secret && (
          <p className="mt-2 text-[13px] text-ink-2">
            Signing secret (shown once): <code className="rounded bg-panel px-1.5 py-0.5 font-mono text-[12px] break-all">{done.secret}</code>
          </p>
        )}
        <Link href="/monitor" className="mt-3 inline-block text-[14px] font-semibold text-blue hover:underline">
          Open Monitor
        </Link>
      </div>
    );

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-stage px-4 py-3.5 text-left text-white transition-colors hover:bg-[#152036]"
      >
        <span className="flex items-center gap-2 font-semibold">
          <BellRing className="h-4 w-4 text-signal" /> Keep watching this repo
        </span>
        <span className="text-[12.5px] text-[#8d99ad]">Set up</span>
      </button>
    );

  return (
    <form onSubmit={submit} className={cx("rounded-2xl bg-stage p-5 text-white", !compact && "sm:p-6")}>
      <p className="flex items-center gap-2 font-semibold">
        <BellRing className="h-4 w-4 text-signal" /> Keep watching this repo
      </p>
      <p className="mt-1 text-[13.5px] leading-relaxed text-[#c9d2e0]">Today&apos;s report is a snapshot. Monitoring re-checks it as the world changes.</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {CHANNELS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setChannel(x.id)}
            className={cx("rounded-full px-3 py-1 text-[13px] font-medium transition-colors", channel === x.id ? "bg-white text-ink" : "text-[#c9d2e0] ring-1 ring-[#2a3850] hover:text-white")}
          >
            {x.label}
          </button>
        ))}
      </div>
      {channel !== "app" && (
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={c.placeholder}
          aria-label={c.hint}
          className="mt-3 w-full rounded-xl bg-[#152036] px-3.5 py-2.5 font-mono text-[13px] text-white ring-1 ring-[#2a3850] outline-none placeholder:text-[#56657d] focus:ring-sweep"
        />
      )}
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-[12.5px] text-[#8d99ad]">{c.hint}</span>
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-fuse px-4 py-2 text-[14px] font-semibold text-white hover:bg-[#2446d8] disabled:opacity-60">
          {busy && <Spinner />} Start monitoring
        </button>
      </div>
      {error && <p className="mt-2 text-[13px] text-[#ff8b8e]">{error}</p>}
    </form>
  );
}

"use client";

import { Check, ChevronDown, Copy, ExternalLink, Quote, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { api, cleanQuote, fmtDate, githubLine, type Finding, type Location, type Vuln } from "@/lib/api";
import { FixPanel } from "./FixPanel";
import { Button, cx, Notice, StateChip } from "./ui";

export function CodeLines({ repo, sha, locations, max = 3 }: { repo: string; sha: string; locations: Location[]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? locations : locations.slice(0, max);
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      {shown.map((l, i) => (
        <a
          key={l.path + l.line + i}
          href={githubLine(repo, sha, l)}
          target="_blank"
          rel="noreferrer"
          className={cx("group block hover:bg-bg", i > 0 && "border-t border-line")}
        >
          <div className="flex items-center justify-between gap-3 bg-line-2/60 px-3 py-1.5 font-mono text-xs text-ink-2">
            <span className="truncate">
              {l.path}:{l.line}
              {l.scope && l.scope !== "prod" && <span className="ml-2 rounded bg-line px-1.5 py-px text-[10px] text-ink-3">{l.scope}</span>}
            </span>
            <ExternalLink className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          </div>
          <pre className="overflow-x-auto px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink">{l.code}</pre>
        </a>
      ))}
      {locations.length > max && (
        <button onClick={() => setAll(!all)} className="w-full border-t border-line px-3 py-1.5 text-left text-xs font-medium text-ink-2 hover:bg-bg">
          {all ? "Show fewer" : `Show ${locations.length - max} more location${locations.length - max === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}

export function BreakCard({ f, repo, sha }: { f: Finding; repo: string; sha: string }) {
  const d = f.details;
  return (
    <article className="rounded-xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-center gap-2">
        <StateChip state={f.state} />
        {f.is_new && <NewChip />}
        <span className="text-xs text-ink-3">
          {d.platform_label}
          {f.deadline && ` · ${f.state === "ticking" ? "shuts down" : "since"} ${fmtDate(f.deadline)}`}
          {d.kind && ` · ${d.kind === "model" ? "AI model" : d.kind}`}
        </span>
        {!d.hardcoded && d.scope === "prod" && <span className="text-xs text-ink-3">· mentioned, not set as a default</span>}
      </div>
      <h3 className="mt-2.5 font-semibold leading-snug">
        <code className="font-mono text-[0.95em]">{f.identifier}</code>{" "}
        <span className="font-normal text-ink-2">{titleTail(f)}</span>
      </h3>
      {f.locations.length > 0 && (
        <div className="mt-3">
          <CodeLines repo={repo} sha={sha} locations={f.locations} max={2} />
        </div>
      )}
      {f.quote && (
        <blockquote className="mt-3 flex gap-2 text-sm text-ink-2">
          <Quote className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden />
          <span>
            <span className="italic">{cleanQuote(f.quote)}</span>{" "}
            {f.source_url && (
              <a href={f.source_url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-blue not-italic hover:underline">
                {d.platform_label} docs
              </a>
            )}
          </span>
        </blockquote>
      )}
      {f.fix && (
        <p className="mt-3 text-sm">
          <span className="font-semibold">Fix: </span>
          {f.fix}
        </p>
      )}
      {d.scope === "prod" && <FixPanel findingId={f.id} identifier={f.identifier} />}
    </article>
  );
}

function titleTail(f: Finding) {
  const label = f.details.platform_label;
  switch (f.state) {
    case "exploded":
      return `was shut down by ${label}${f.deadline ? ` on ${fmtDate(f.deadline)}` : ""}.`;
    case "rerouted":
      return `was retired by ${label}; requests are silently served by a different model.`;
    case "unsupported":
      return `is past end of support on ${label}.`;
    case "ticking":
      return `shuts down in ${f.details.days_left} days.`;
    default:
      return `is deprecated by ${label}.`;
  }
}

const SEV: Record<string, string> = { critical: "text-red", high: "text-orange", medium: "text-[#9a7a10]", low: "text-ink-3" };

export function SecurityCard({ f, repo, sha }: { f: Finding; repo: string; sha: string }) {
  const [open, setOpen] = useState(f.state === "exploited" || f.state === "reachable");
  const d = f.details;
  const vulns = d.vulns || [];
  const kev = vulns.filter((v) => v.kev);
  return (
    <article className="rounded-xl border border-line bg-panel">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-4 p-5 text-left" aria-expanded={open}>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <StateChip state={f.state} />
            {f.is_new && <NewChip />}
            <span className={cx("text-xs font-semibold capitalize", SEV[f.severity])}>{d.advisory_severity || f.severity}</span>
            <span className="text-xs text-ink-3">
              {d.ecosystem}
              {d.dev && " · dev dependency"}
              {d.direct === false && " · transitive"}
            </span>
          </span>
          <span className="mt-2 block font-semibold">
            <code className="font-mono text-[0.95em]">
              {d.package}@{d.version}
            </code>{" "}
            <span className="font-normal text-ink-2">
              · {vulns.length} known vulnerabilit{vulns.length === 1 ? "y" : "ies"}
              {kev.length > 0 && <span className="font-semibold text-red"> · {kev.length} exploited in the wild</span>}
            </span>
          </span>
          <span className="mt-1 block text-sm text-ink-2">{f.fix}</span>
        </span>
        <ChevronDown className={cx("mt-1 h-4 w-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 border-t border-line p-5">
          {f.locations.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-ink-2">{f.state === "reachable" ? "Where your code calls it" : "Where your code imports it"}</p>
              <CodeLines repo={repo} sha={sha} locations={f.locations} max={2} />
            </div>
          )}
          <ul className="divide-y divide-line rounded-lg border border-line">
            {vulns.slice(0, 12).map((v) => (
              <VulnRow key={v.id} v={v} />
            ))}
          </ul>
          {vulns.length > 12 && <p className="text-xs text-ink-3">+ {vulns.length - 12} more advisories for this version.</p>}
          {d.manifests && d.manifests.length > 0 && <p className="text-xs text-ink-3">Found in {d.manifests.join(", ")}</p>}
          {vulns.some((v) => v.fixed.length > 0) && <FixPanel findingId={f.id} identifier={f.identifier} />}
        </div>
      )}
    </article>
  );
}

function VulnRow({ v }: { v: Vuln }) {
  return (
    <li className="px-3.5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <a href={v.url} target="_blank" rel="noreferrer" className="font-mono text-xs text-blue hover:underline">
          {v.cves[0] || v.id}
        </a>
        <span className={cx("text-xs font-semibold capitalize", SEV[v.severity])}>{v.severity}</span>
        {v.kev && (
          <span className="inline-flex items-center gap-1 rounded bg-red-tint px-1.5 py-px text-[11px] font-semibold text-red">
            <ShieldAlert className="h-3 w-3" aria-hidden /> CISA: exploited{v.kev_info?.added ? ` since ${fmtDate(v.kev_info.added)}` : ""}
          </span>
        )}
        {v.epss >= 0.01 && <span className="text-[11px] text-ink-3">EPSS {(v.epss * 100).toFixed(v.epss >= 0.1 ? 0 : 1)}%</span>}
        {v.fixed.length > 0 && <span className="text-[11px] text-ink-3">fixed in {v.fixed.slice(-2).join(", ")}</span>}
      </div>
      <p className="mt-1 text-ink">{v.plain || v.summary}</p>
      {v.affected_when && <p className="mt-0.5 text-xs text-ink-2">Affected when: {v.affected_when}</p>}
      {v.symbols.length > 0 && <p className="mt-0.5 font-mono text-[11px] text-ink-3">Vulnerable: {v.symbols.slice(0, 4).join(", ")}</p>}
    </li>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-ink-2">{label}</p>
      <div className="flex items-center gap-1 rounded-lg border border-line bg-bg pl-3">
        <code className="min-w-0 flex-1 truncate py-2 font-mono text-xs text-ink-2">{value}</code>
        <button
          onClick={() => {
            navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="rounded-md p-2 text-ink-3 hover:text-ink"
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check className="h-4 w-4 text-green" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export function WatchForm({ repo }: { repo: string }) {
  const [channel, setChannel] = useState<"gchat" | "slack" | "webhook">("slack");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string; secret?: string | null } | null>(null);
  const placeholder = { gchat: "https://chat.googleapis.com/v1/spaces/…", slack: "https://hooks.slack.com/services/…", webhook: "https://your-app.com/hooks/defuse" }[channel];
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setResult(null);
        try {
          const r = await api<{ test?: string; signing_secret?: string | null }>("/api/watches", { method: "POST", body: JSON.stringify({ repo, channel, url }) });
          setResult({
            ok: true,
            msg: r.test === "delivered" ? "Watching. We sent a test message to check the connection." : `Watching. The test message didn't arrive (${r.test}); check the URL.`,
            secret: r.signing_secret,
          });
        } catch (err) {
          setResult({ ok: false, msg: err instanceof Error ? err.message : "Couldn't create the watch." });
        } finally {
          setBusy(false);
        }
      }}
      className="space-y-3"
    >
      <div className="flex rounded-lg border border-line bg-bg p-0.5 text-sm">
        {(["slack", "gchat", "webhook"] as const).map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setChannel(c)}
            className={cx("flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-[13px] font-medium", channel === c ? "bg-panel text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-ink-2")}
          >
            {c === "gchat" ? "Google Chat" : c === "slack" ? "Slack" : "Webhook"}
          </button>
        ))}
      </div>
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder={placeholder}
        required
        className="w-full rounded-lg border border-line bg-panel px-3 py-2 font-mono text-xs outline-none focus:border-ink-3"
      />
      <Button type="submit" variant="secondary" busy={busy} className="w-full">
        Watch this repo
      </Button>
      {result && <Notice tone={result.ok ? "success" : "error"}>{result.msg}</Notice>}
      {result?.secret && <CopyField label="Webhook signing secret (shown once)" value={result.secret} />}
    </form>
  );
}

function NewChip() {
  return <span className="rounded-md bg-blue-tint px-2 py-0.5 text-xs font-semibold text-blue">New since last scan</span>;
}

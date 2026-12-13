"use client";

import { ArrowUp, ExternalLink, Loader2, Quote, ShieldAlert, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cleanQuote, daysUntil, fmtDate, type Finding } from "@/lib/api";
import { Message, useAgentChat } from "../AgentChat";
import { FixPanel } from "../FixPanel";
import { CodeLines } from "./CodeLines";
import { cx, StateChip } from "../ui";

const DOT: Record<string, string> = {
  exploded: "bg-red", rerouted: "bg-violet", unsupported: "bg-orange", ticking: "bg-signal", deprecated: "bg-ink-3",
  rejected: "bg-red", ignored: "bg-amber", shape: "bg-orange", replaced: "bg-violet", upgrade: "bg-violet", conditional: "bg-violet",
  exploited: "bg-red", reachable: "bg-red", imported: "bg-orange", not_called: "bg-ink-3", indirect: "bg-line", dev_only: "bg-line",
};

const isContract = (f: Finding) => f.details.kind === "contract";
const modelList = (f: Finding) => {
  const m = (f.details.models || []).filter((x) => !x.includes(" "));
  return m.length ? m.slice(0, 2).join(", ") + (m.length > 2 ? ` +${m.length - 2}` : "") : "";
};

export function name(f: Finding) {
  if (isContract(f)) return f.details.param || f.identifier;
  return f.details.kind === "language" ? `${f.details.platform_label} ${f.identifier}` : f.category === "security" ? `${f.details.package} ${f.details.version}` : f.identifier;
}

export function shortTitle(f: Finding): string {
  const d = f.details;
  if (f.category === "security") {
    const kev = d.vulns?.filter((v) => v.kev).length ?? 0;
    const n = d.vulns?.length ?? 0;
    return kev ? `${kev} vulnerabilit${kev === 1 ? "y" : "ies"} exploited in the wild` : `${n} known vulnerabilit${n === 1 ? "y" : "ies"}`;
  }
  if (isContract(f)) {
    const m = modelList(f) || "the model";
    switch (f.state) {
      case "rejected":
        return d.effect === "sdk" ? `Rejected by the API version your SDK sends` : `${m} returns 400`;
      case "ignored":
        return `${m} ignores it, with no error`;
      case "shape":
        return `${m} changed the response shape`;
      case "conditional":
        return "Fails when a reasoning model is configured";
      case "upgrade":
        return "Rejected after the anthropic 2.0 upgrade";
      default:
        return `Replaced on ${m}`;
    }
  }
  switch (f.state) {
    case "exploded":
      return `Shut down ${f.deadline ? fmtDate(f.deadline) : ""}`.trim();
    case "rerouted":
      return "Retired, silently rerouted";
    case "unsupported":
      return `No security updates since ${fmtDate(f.deadline)}`;
    case "ticking":
      return `${d.kind === "language" ? "Loses security support" : "Shuts down"} in ${daysUntil(f.deadline)} days`;
    default:
      return "Deprecated";
  }
}

/** Plain-language impact, derived from facts (no AI needed). */
export function whyItMatters(f: Finding): string {
  const d = f.details;
  const vendor = d.platform_label || "the vendor";
  if (f.category === "security") {
    const kev = d.vulns?.some((v) => v.kev);
    const how = f.state === "reachable" ? "Your code calls the vulnerable function." : d.imported ? "Your code imports this package." : "Your code doesn't import it directly; it arrives through another dependency.";
    return `${kev ? "Attackers are exploiting at least one of these vulnerabilities right now (CISA's Known Exploited Vulnerabilities list). " : ""}${how} ${f.fix ? f.fix + "." : ""}`;
  }
  if (isContract(f)) {
    const m = modelList(f) || "this model";
    switch (f.state) {
      case "rejected":
        return d.effect === "sdk"
          ? `Your anthropic SDK (${d.sdk_version}) sends an API version that refuses \`${d.param}\`. Every request that sets it fails with a 400 error, so this code path is broken now.`
          : `${vendor} rejects \`${d.param}\` on ${m}. Every request from this code returns a 400 error, and retries fail the same way.`;
      case "ignored":
        return `The request succeeds, but ${m} no longer applies \`${d.param}\`. Behaviour you tuned with it has quietly changed, and nothing in your logs says so.`;
      case "shape":
        return `On ${m}, the first content block may not be text (for example, thinking comes first). Code that reads the first block gets the wrong thing or crashes.`;
      case "conditional":
        return `The model here comes from config, so this works today. The moment someone points it at a reasoning model (o-series, GPT-5 and later), every request fails with a 400. That is how most of these bugs ship.`;
      case "upgrade":
        return `Works on your current anthropic SDK (${d.sdk_version}). Version 2.0 switches to an API version that rejects \`${d.param}\`, so the upgrade breaks this call.`;
      default:
        return `${vendor} has replaced \`${d.param}\` on ${m}. It still works for now; the replacement is where new behaviour lands.`;
    }
  }
  if (d.kind === "language")
    return f.state === "ticking"
      ? `${vendor} ${f.identifier} stops getting security fixes on ${fmtDate(f.deadline)}. After that, new vulnerabilities in the runtime itself stay open in your containers and CI.`
      : `${vendor} ${f.identifier} no longer gets security fixes. New vulnerabilities in the runtime stay open, and base images and CI runners start dropping it.`;
  switch (f.state) {
    case "exploded":
      return d.kind === "runtime"
        ? `${vendor} has deprecated this runtime: no security patches, and creating or updating functions on it gets blocked.`
        : `${vendor} shut this down. Every request that uses it now fails, so the code path below is broken today.`;
    case "rerouted":
      return `${vendor} retired this and quietly serves requests with a different model. Responses, latency and cost change without any error to tell you.`;
    case "ticking":
      return `${vendor} shuts this down on ${fmtDate(f.deadline)}. After that, requests fail. Migrating now gives you time to test the replacement.`;
    default:
      return `${vendor} has deprecated this. It still works, but removal usually follows.`;
  }
}

export function FindingList({ title, items, selected, onSelect, hint, tone }: { title: string; items: Finding[]; selected?: number; onSelect: (f: Finding) => void; hint?: string; tone?: "signal" | "breach" }) {
  if (!items.length) return null;
  return (
    <div>
      <p className={cx("flex items-baseline justify-between px-3 pb-1 text-[13px] font-semibold", tone === "signal" ? "text-orange" : tone === "breach" ? "text-red" : "text-ink-3")}>
        <span className="flex items-center gap-2">
          {tone && <span className={cx("h-2 w-2 rounded-full", tone === "signal" ? "bg-signal" : "bg-breach")} />}
          {title}
        </span>
        <span className="tabular-nums">{items.length}</span>
      </p>
      {hint && <p className="px-3 pb-2 text-[12px] text-ink-3">{hint}</p>}
      <ul className="space-y-1">
        {items.map((f, i) => (
          <li key={f.id} id={`f-${f.id}`} className="feed-line" style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
            <button
              onClick={() => onSelect(f)}
              aria-pressed={selected === f.id}
              className={cx(
                "flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors",
                selected === f.id ? "bg-blue-tint shadow-[inset_3px_0_0_var(--color-blue),0_0_0_1px_var(--color-blue)]" : "hover:bg-panel",
              )}
            >
              <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT[f.state] || "bg-line")} />
              <span className="min-w-0">
                <span className="block truncate font-mono text-[13px] text-ink">{name(f)}</span>
                <span className="block truncate text-[12.5px] text-ink-2">
                  {shortTitle(f)}
                  {f.category === "break" && f.details.platform_label && <span className="text-ink-3"> · {f.details.platform_label}</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FindingDetail({ f, repo, sha, scanId }: { f: Finding; repo: string; sha: string; scanId: string }) {
  const d = f.details;
  const vulns = d.vulns || [];
  return (
    <article key={f.id} className="feed-line">
      <div className="flex flex-wrap items-center gap-2">
        <StateChip state={f.state} />
        {d.platform_label && <span className="text-[13px] text-ink-3">{d.platform_label}</span>}
        {f.category === "security" && <span className="text-[13px] text-ink-3">{d.ecosystem}</span>}
        {f.is_new && <span className="rounded-full bg-blue-tint px-2 py-0.5 text-xs font-semibold text-blue">New since last scan</span>}
      </div>
      <h2 className="display mt-3 text-[1.7rem] font-semibold break-words sm:text-[2rem]">{name(f)}</h2>
      <p className="mt-1 text-[15px] text-ink-2">{shortTitle(f)}</p>

      <Block title="Why it matters">
        <p className="text-[15px] leading-relaxed">
          <Ticks text={whyItMatters(f)} />
        </p>
      </Block>

      {isContract(f) && <RequestDiff f={f} />}

      {f.locations.length > 0 && (
        <Block title={`Where (${f.locations.length})`}>
          <CodeLines repo={repo} sha={sha} locations={f.locations} max={3} />
        </Block>
      )}

      {f.category === "break" && f.quote && (
        <Block title="Evidence">
          <blockquote className="flex gap-2.5 rounded-xl bg-bg px-4 py-3 text-[13.5px] text-ink-2">
            <Quote className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden />
            <span>
              <span className="italic">{cleanQuote(f.quote)}</span>{" "}
              {f.source_url && (
                <a href={f.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 whitespace-nowrap text-blue not-italic hover:underline">
                  {d.platform_label} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </span>
          </blockquote>
        </Block>
      )}

      {f.category === "security" && vulns.length > 0 && (
        <Block title={`Advisories (${vulns.length})`}>
          <ul className="divide-y divide-line overflow-hidden rounded-xl ring-1 ring-line">
            {vulns.slice(0, 4).map((v) => (
              <li key={v.id} className="px-4 py-3 text-[13.5px]">
                <span className="flex flex-wrap items-center gap-2">
                  <a href={v.url} target="_blank" rel="noreferrer" className="font-mono text-[12px] text-blue hover:underline">
                    {v.cves[0] || v.id}
                  </a>
                  <span className="font-semibold capitalize text-ink-2">{v.severity}</span>
                  {v.kev && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-tint px-2 py-px text-[11px] font-semibold text-red">
                      <ShieldAlert className="h-3 w-3" /> Exploited in the wild
                    </span>
                  )}
                </span>
                <span className="mt-1 block">{v.plain || v.summary}</span>
              </li>
            ))}
            {vulns.length > 4 && <li className="px-4 py-2 text-[12px] text-ink-3">+ {vulns.length - 4} more</li>}
          </ul>
        </Block>
      )}

      <Block title="Fix">
        <p className="text-[15px]">
          <Ticks text={f.fix || "No vendor-recommended replacement. Ask Mender for options."} />
        </p>
        {(f.category === "break" ? d.scope === "prod" : vulns.some((v) => v.fixed.length > 0)) && <FixPanel findingId={f.id} identifier={f.identifier} />}
      </Block>

      <AgentThread key={f.id} f={f} scanId={scanId} />
    </article>
  );
}

/** Renders `code` spans in plain-language text. */
function Ticks({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.startsWith("`") && part.endsWith("`") ? (
          <code key={i} className="rounded-md bg-bg px-1.5 py-px font-mono text-[0.88em] ring-1 ring-line">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function RequestDiff({ f }: { f: Finding }) {
  const d = f.details;
  const accepts = f.state === "ignored" ? "has no effect" : d.replacement || "omit it";
  return (
    <Block title="What you send vs. what the model accepts">
      <div className="grid overflow-hidden rounded-xl font-mono text-[13px] ring-1 ring-line sm:grid-cols-2">
        <div className="bg-red-tint/60 px-4 py-3">
          <span className="block font-sans text-[12px] text-ink-3">Your code sends</span>
          <span className="text-red line-through decoration-red/40">{d.param}</span>
        </div>
        <div className="border-t border-line bg-green-tint/60 px-4 py-3 sm:border-t-0 sm:border-l">
          <span className="block font-sans text-[12px] text-ink-3">{f.state === "ignored" ? "The model" : d.effect === "sdk" ? "The new API accepts" : "The model accepts"}</span>
          <span className="text-green">{accepts}</span>
        </div>
      </div>
      {d.rule && <p className="mt-2.5 text-[13.5px] text-ink-2">{d.rule}</p>}
    </Block>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="mb-2.5 text-[12.5px] font-semibold text-ink-3">{title}</h3>
      {children}
    </section>
  );
}

/** The agent, scoped to one finding. */
function AgentThread({ f, scanId }: { f: Finding; scanId: string }) {
  const { messages, busy, send } = useAgentChat(scanId);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages]);
  const ask = (q: string) => {
    if (!q.trim()) return;
    send(q, f.id);
    setInput("");
  };
  const where = f.locations[0] ? ` (${f.locations[0].path}:${f.locations[0].line})` : "";
  return (
    <section className="mt-9 overflow-hidden rounded-[22px] bg-panel shadow-[0_0_0_1px_var(--color-line)]">
      <div className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink">
          <span className="h-2 w-2 rounded-full bg-fuse" />
        </span>
        <div>
          <p className="text-sm font-semibold leading-tight">Ask Mender</p>
          <p className="text-[12px] text-ink-3">Mender reads your repo, checks the vendor docs, and writes the fix</p>
        </div>
      </div>
      <div className="space-y-5 px-5 py-5">
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {[
              [`Explain this${where}: why does it matter and how do I fix it?`, "Explain this finding"],
              ["Where else in the repo is this used, and what breaks when it fails?", "What breaks?"],
              ["Write the patch for this finding.", "Write the patch"],
            ].map(([q, label], i) => (
              <button
                key={label}
                onClick={() => ask(q)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors",
                  i === 0 ? "bg-ink text-white hover:bg-[#25303b]" : "bg-bg text-ink-2 ring-1 ring-line hover:text-ink hover:ring-ink-3",
                )}
              >
                {i === 0 && <Sparkles className="h-3.5 w-3.5" />} {label}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <Message key={i} m={m} />
        ))}
        <div ref={endRef} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="flex items-end gap-2 border-t border-line p-3"
      >
        <label htmlFor={`ask-${f.id}`} className="sr-only">
          Ask about this finding
        </label>
        <textarea
          id={`ask-${f.id}`}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(input);
            }
          }}
          placeholder="Ask anything about this finding…"
          className="max-h-32 min-h-[2.4rem] flex-1 resize-none bg-transparent px-2 py-2 text-[14px] outline-none placeholder:text-ink-3 focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send"
          className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white", busy || !input.trim() ? "bg-line text-ink-3" : "bg-fuse")}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}

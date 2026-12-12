"use client";

import { ArrowUpRight } from "lucide-react";
import { AgentReplay } from "@/components/landing/AgentReplay";
import { RequestInspector } from "@/components/landing/RequestInspector";
import { TerminalReplay } from "@/components/landing/TerminalReplay";
import { useInView } from "@/components/landing/useInView";
import { RepoInput } from "@/components/RepoInput";
import { cx } from "@/components/ui";
import { BRAND } from "@/lib/brand";

const MODES = [
  {
    tone: "text-violet",
    dot: "bg-violet",
    name: "Retired",
    what: "The vendor shuts the model down. Every request returns 404.",
    story: "739 GitHub issues this year report Anthropic\u2019s not_found_error for a Claude model, ten times last year\u2019s count.",
    src: ["GitHub issue search", "https://github.com/search?q=%22not_found_error%22+%22model%3A+claude%22+created%3A%3E%3D2026-01-01&type=issues"],
  },
  {
    tone: "text-red",
    dot: "bg-red",
    name: "Rejected",
    what: "A newer model refuses a parameter your code sends. Every request returns 400.",
    story: "OpenClaw sent max_tokens to GPT-5.2: one renamed parameter, 100% of requests failed, and the retries failed too.",
    src: ["Write-up", "https://dev.to/oolongtea2026/the-one-parameter-that-broke-every-gpt-5-call-5ead"],
  },
  {
    tone: "text-orange",
    dot: "bg-amber",
    name: "Silently ignored",
    what: "The request succeeds, but your setting stopped doing anything. No error, no warning.",
    story: "Gemini 3.6 and later ignore temperature. One team's reasoning_effort was dropped for 13 days before anyone noticed.",
    src: ["Postmortem", "https://wallabytoken.com/blog/p/reasoning-effort-silent-drop"],
  },
];

const ISSUES = [
  ["openai/openai-agents-js", "Chat Completions model sends deprecated max_tokens, which reasoning models reject", "https://github.com/openai/openai-agents-js/issues/2843"],
  ["github/copilot-cli", "Chat Completions sends unsupported max_tokens for GPT-5.1", "https://github.com/github/copilot-cli/issues/5677"],
  ["ClickHouse/ClickHouse", "Unsupported parameter: 'max_tokens' with newer OpenAI models", "https://github.com/ClickHouse/ClickHouse/issues/132808"],
  ["lobehub/lobehub", "Sends top_p/temperature to gpt-6-luna, request rejected", "https://github.com/lobehub/lobehub/issues/22657"],
  ["mem0ai/mem0", "GPT-6 models send unsupported max_tokens instead of max_completion_tokens", "https://github.com/mem0ai/mem0/issues/7836"],
  ["SAP/ai-sdk-python", "Proxy forwards unsupported 'temperature' and 'n' to reasoning models", "https://github.com/SAP/ai-sdk-python/issues/231"],
  ["confident-ai/deepeval", "Always sends temperature=0.0, so servers that reject it return 400", "https://github.com/confident-ai/deepeval/issues/3959"],
  ["TanStack/schemas", "Probe sends max_tokens, which GPT-6.2 rejects", "https://github.com/TanStack/schemas/issues/838"],
];

export default function Landing() {
  return (
    <>
      {/* ------------------------------------------------------------ hero */}
      <section id="top" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-24">
        <div className="max-w-4xl">
          <p className="rise inline-flex items-center gap-2 rounded-full bg-panel px-3 py-1 text-[13px] text-ink-2 shadow-[0_0_0_1px_var(--color-line)]">
            <span className="h-1.5 w-1.5 rounded-full bg-fuse" /> For teams shipping LLM features
          </p>
          <h1 className="display rise mt-7 text-[3.2rem] text-balance sm:text-[5.6rem]" style={{ animationDelay: "80ms" }}>
            Your LLM calls are dependencies. Nothing checks them.
          </h1>
          <p className="rise mt-7 max-w-2xl text-[18px] leading-relaxed text-ink-2" style={{ animationDelay: "180ms" }}>
            {BRAND.name} reads every call to OpenAI, Anthropic and Gemini in your repo and flags the ones that will be rejected, the settings that are
            silently ignored, and the models being retired, with the vendor&apos;s own words and the fix.
          </p>
          <div className="rise mt-10 max-w-xl" style={{ animationDelay: "280ms" }}>
            <RepoInput autoFocus />
          </div>
          <p className="rise mt-4 text-[13px] text-ink-3" style={{ animationDelay: "340ms" }}>
            Read-only · Public GitHub repos · Results in under a minute ·{" "}
            <a href="/repo/khoj-ai/khoj" className="font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
              See an example report
            </a>
          </p>
        </div>
      </section>

      <section className="rise mx-auto mt-16 max-w-6xl px-3 sm:px-6" style={{ animationDelay: "420ms" }}>
        <RequestInspector />
      </section>

      {/* ------------------------------------------------------------ three ways */}
      <Section id="why" title="Three ways an LLM call breaks" sub="Vendors change models and parameters every few months. Your code finds out in production.">
        <Modes />
      </Section>

      {/* ------------------------------------------------------------ in the wild */}
      <Section
        title="It's already happening in repos you know"
        sub="813 GitHub issues this year report the max_tokens rejection alone. A few from projects you may use:"
      >
        <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-panel shadow-[0_0_0_1px_var(--color-line)]">
          {ISSUES.map(([repo, title, url]) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noreferrer" className="group grid gap-1 px-5 py-4 transition-colors hover:bg-bg sm:grid-cols-[15rem_minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:px-6">
                <span className="font-mono text-[13px] font-medium">{repo}</span>
                <span className="text-[15px] text-ink-2">{title}</span>
                <ArrowUpRight className="hidden h-4 w-4 text-ink-3 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink sm:block" />
              </a>
            </li>
          ))}
        </ul>
      </Section>

      {/* ------------------------------------------------------------ positioning */}
      <Section id="fit" title="What your package manager can't see" sub="Keep Dependabot for version bumps. It watches packages; your LLM calls are strings in your code.">
        <Coverage />
      </Section>

      {/* ------------------------------------------------------------ how */}
      <Section id="how" title="Three steps. Under a minute.">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
          <ol className="space-y-8">
            <Step n={1} t="Paste a repo">
              Any public GitHub repo. Code, config, Dockerfiles, CI workflows and lockfiles are read at one commit. Nothing is installed or run.
            </Step>
            <Step n={2} t="See what will break">
              Every LLM call checked against each vendor&apos;s current rules, at its exact line, with the vendor&apos;s own words. Plus retired runtimes, CI
              actions and the dependency vulnerabilities attackers actually exploit.
            </Step>
            <Step n={3} t="Ship the fix">
              The agent reads your code, explains the impact, and writes a patch for your commit, with a replacement that is still live.
            </Step>
          </ol>
          <TerminalReplay />
        </div>
      </Section>

      {/* ------------------------------------------------------------ agent */}
      <Section id="agent" title="Then ask the agent">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
          <AgentReplay />
          <div className="space-y-4 text-[16px] leading-relaxed text-ink-2">
            <p className="text-xl font-medium tracking-tight text-ink">It doesn&apos;t guess. It opens your files.</p>
            <p>
              The agent searches your repo at the scanned commit, finds when the code runs and what calls it, quotes the vendor, and writes a patch that
              applies cleanly. It checks the replacement isn&apos;t retired too.
            </p>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ FAQ */}
      <Section id="faq" title="Questions">
        <div className="divide-y divide-line rounded-[22px] bg-panel px-5 shadow-[0_0_0_1px_var(--color-line)] sm:px-7">
          {[
            ["Which calls does it understand?", "The OpenAI, Anthropic and Google Gemini SDKs, LangChain chat models and the Vercel AI SDK, in Python and TypeScript. It reads the model and every parameter each call sends."],
            ["What if the model comes from config?", "If a call sends max_tokens to whatever model is configured, it's flagged as breaking the moment someone picks a reasoning model, which is how most of these bugs happen. Rules that hold for every model, like Anthropic's newest API version, apply regardless."],
            ["How do I know a finding is real?", "Every rule links to the vendor's own page and quotes it. Rules are re-read daily and only used when the quote is still on the page."],
            ["Does it run my code?", "No. It reads a snapshot of the repo and deletes it after the scan."],
            ["Private repos? Pricing?", "Public GitHub repos today, free while in beta. Private repos arrive with the GitHub App."],
          ].map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium">
                {q}
                <span className="text-xl leading-none text-ink-3 transition-transform duration-300 group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 max-w-3xl leading-relaxed text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </Section>

      {/* ------------------------------------------------------------ CTA */}
      <section className="mx-auto mt-32 max-w-6xl px-3 sm:px-6">
        <div className="rounded-[28px] bg-stage px-6 py-16 text-white sm:px-14 sm:py-24">
          <h2 className="display max-w-3xl text-[2.6rem] sm:text-[4rem]">Change models on your schedule, not your vendor&apos;s.</h2>
          <p className="mt-5 max-w-xl text-[17px] text-[#b5b9c0]">Paste a repo. You&apos;ll know which calls break before your users do.</p>
          <div className="mt-10 max-w-xl">
            <RepoInput showExamples={false} />
          </div>
        </div>
      </section>
    </>
  );
}

function Section({ id, title, sub, children }: { id?: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto mt-32 max-w-6xl scroll-mt-28 px-4 sm:px-6">
      <h2 className="display max-w-3xl text-[2.5rem] text-balance sm:text-[3.6rem]">{title}</h2>
      {sub && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-ink-2">{sub}</p>}
      <div className="mt-12">{children}</div>
    </section>
  );
}

function Modes() {
  const { ref, seen } = useInView<HTMLDivElement>(0.25);
  return (
    <div ref={ref} className="grid gap-px overflow-hidden rounded-[22px] bg-line shadow-[0_0_0_1px_var(--color-line)] md:grid-cols-3">
      {MODES.map((m, i) => (
        <div
          key={m.name}
          className={cx("flex flex-col bg-panel p-7 transition-all duration-700", seen ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0")}
          style={{ transitionDelay: `${i * 120}ms`, transitionTimingFunction: "var(--ease-out)" }}
        >
          <p className={cx("flex items-center gap-2 text-sm font-semibold", m.tone)}>
            <span className={cx("h-2 w-2 rounded-full", m.dot)} /> {m.name}
          </p>
          <p className="mt-4 text-[19px] leading-snug font-medium tracking-tight">{m.what}</p>
          <p className="mt-4 flex-1 leading-relaxed text-ink-2">{m.story}</p>
          <a href={m.src[1]} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-0.5 text-[13px] text-ink-3 hover:text-ink">
            {m.src[0]} <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      ))}
    </div>
  );
}

function Coverage() {
  const { ref, seen } = useInView<HTMLDivElement>(0.3);
  const rows = [
    { what: "Package versions in your lockfiles", who: "Dependabot, Snyk, Renovate", ours: false },
    { what: "The model and parameters each LLM call sends", who: BRAND.name, ours: true },
    { what: "Retired runtimes, CI actions, and vulnerabilities attackers exploit", who: `${BRAND.name}, ranked by real risk`, ours: true },
  ];
  return (
    <div ref={ref} className="overflow-hidden rounded-[22px] bg-panel shadow-[0_0_0_1px_var(--color-line)]">
      {rows.map((r, i) => (
        <div key={r.what} className={cx("grid gap-3 px-6 py-6 sm:grid-cols-2 sm:items-center sm:gap-10 sm:px-8", i > 0 && "border-t border-line")}>
          <p className="text-[17px] font-medium tracking-tight">{r.what}</p>
          <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-line-2">
              <div
                className={cx("h-1.5 rounded-full transition-[width] duration-1000", r.ours ? "bg-ink" : "bg-ink-3/50")}
                style={{ width: seen ? "100%" : "0%", transitionDelay: `${i * 160}ms`, transitionTimingFunction: "var(--ease-out)" }}
              />
            </div>
            <p className={cx("mt-2 text-[14px]", r.ours ? "font-semibold text-ink" : "text-ink-2")}>{r.who}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Step({ n, t, children }: { n: number; t: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-4">
      <span className="font-mono text-sm text-ink-3">0{n}</span>
      <span>
        <span className="block text-xl font-medium tracking-tight">{t}</span>
        <span className="mt-1.5 block leading-relaxed text-ink-2">{children}</span>
      </span>
    </li>
  );
}

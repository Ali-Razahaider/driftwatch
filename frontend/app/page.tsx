"use client";

import { ArrowUpRight } from "lucide-react";
import { Alerts } from "@/components/landing/Alerts";
import { Catches } from "@/components/landing/Catches";
import { Feed, LiveBar } from "@/components/landing/Feed";
import { Horizon } from "@/components/landing/Horizon";
import { ReachPath } from "@/components/landing/ReachPath";
import { RequestInspector } from "@/components/landing/RequestInspector";
import { ScrollWords } from "@/components/landing/ScrollWords";
import { Steps } from "@/components/landing/Steps";
import { useInView } from "@/components/landing/useInView";
import { Watch } from "@/components/landing/Watch";
import { RepoInput } from "@/components/RepoInput";
import { cx } from "@/components/ui";
import { BRAND } from "@/lib/brand";
import { FAQ, ISSUES, MOMENTS, STATS } from "@/lib/content";

export default function Landing() {
  return (
    <>
      <LiveBar />

      {/* ------------------------------------------------------------ hero */}
      <section id="start" className="relative scroll-mt-24">
        <div className="grain pointer-events-none absolute inset-x-0 top-0 h-[560px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
          <p className="rise flex items-center gap-2 text-[14px] font-medium text-ink-2">
            <span className="h-px w-8 bg-ink-3" /> Continuous monitoring for engineering and security teams
          </p>
          <h1 className="display rise mt-6 max-w-5xl text-[3.1rem] text-balance sm:text-[5.4rem]" style={{ animationDelay: "80ms" }}>
            The ground moves under your code every day.
          </h1>
          <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
            <p className="rise max-w-xl text-[18px] leading-relaxed text-ink-2" style={{ animationDelay: "180ms" }}>
              Models get retired. Parameters stop working. A library you shipped last year lands on the list attackers use. {BRAND.name} is a team of agents
              that watches everything your repos depend on and tells you which change will cause an outage or a breach, at the exact line, before it happens.
            </p>
            <div className="rise" style={{ animationDelay: "260ms" }}>
              <RepoInput />
            </div>
          </div>
        </div>
        <div className="rise relative mx-auto mt-14 max-w-6xl px-3 sm:px-6" style={{ animationDelay: "380ms" }}>
          <Horizon />
          <p className="mt-3 px-1 text-[13px] text-ink-3">
            Live from {BRAND.name}&apos;s own feeds: CISA&apos;s Known Exploited Vulnerabilities catalog and quote-verified vendor shutdown notices.
          </p>
        </div>
      </section>

      {/* ------------------------------------------------------------ stakes */}
      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-px overflow-hidden rounded-[20px] bg-line ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.n} className="flex flex-col bg-panel p-6">
              <p className="display text-[2.6rem]">{s.n}</p>
              <p className="mt-3 flex-1 text-[14.5px] leading-relaxed text-ink-2">{s.label}</p>
              <a href={s.src.url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink">
                {s.src.label} <ArrowUpRight className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ the turn into the problem */}
      <section className="mx-auto mt-32 max-w-5xl px-4 sm:px-6">
        <ScrollWords
          text="Every week a vendor retires a model, a parameter stops working, and a library you shipped lands on the list attackers use. Your users notice before your team does."
          accents={{ retires: "var(--color-orange)", stops: "var(--color-orange)", attackers: "var(--color-red)", notice: "var(--color-ink)" }}
        />
      </section>

      {/* ------------------------------------------------------------ problem */}
      <Section id="problem" kicker="The problem" title="Nobody on the team is watching all of it." sub="Teams are big, vendors ship weekly, and exploits now land the day a bug is published. The quiet changes are the ones that hurt.">
        <Moments />
      </Section>

      {/* ------------------------------------------------------------ the watch */}
      <section id="watch" className="mt-32 scroll-mt-20 bg-stage py-24 text-white sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-[14px] font-medium text-sweep">{BRAND.stack}</p>
          <h2 className="display mt-4 max-w-3xl text-[2.6rem] text-balance sm:text-[4rem]">Now picture a watch that never sleeps.</h2>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-[#c9d2e0]">
            Six agents, each with one job. Herald reads the vendors, Scout maps your code, Warden and Tracer find what breaks and what&apos;s exploitable, Marshal
            decides what matters and tells you, Mender fixes it.
          </p>
          <div className="mt-14">
            <Watch />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ how */}
      <Section id="how" kicker="How it works" title="Repo in. Risk out. Watching in between.">
        <Steps />
      </Section>

      {/* ------------------------------------------------------------ two kinds of risk */}
      <Section kicker="What it catches" title="Two kinds of risk, one list." sub="Ranked together, because an outage and a breach both land on the same team.">
        <Catches />
        <div className="mt-16 grid gap-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col rounded-[20px] bg-panel p-6 ring-1 ring-line sm:p-7">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-orange">
              <span className="h-2 w-2 rounded-full bg-signal" /> What will break
            </p>
            <p className="mt-3 text-[17px] leading-relaxed text-ink-2">
              Models retired or silently rerouted. Parameters a newer model rejects or ignores. Runtimes and CI actions past end of life. Each with the vendor&apos;s
              own words.
            </p>
            <div className="mt-6">
              <RequestInspector stacked />
            </div>
          </div>
          <div className="flex min-w-0 flex-col rounded-[20px] bg-panel p-6 ring-1 ring-line sm:p-7">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-red">
              <span className="h-2 w-2 rounded-full bg-breach" /> What can be exploited
            </p>
            <p className="mt-3 text-[17px] leading-relaxed text-ink-2">
              Vulnerabilities attackers are using right now, and the ones your code actually reaches. The rest goes to the bottom of the list, where it belongs.
            </p>
            <div className="mt-6">
              <ReachPath />
            </div>
            <p className="mt-4 text-[12.5px] text-ink-3">From a real scan of mem0ai/mem0.</p>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ alerts */}
      <Section kicker="Monitoring" title="Alerts where your team already works.">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="space-y-5 text-[16.5px] leading-relaxed text-ink-2">
            <p>
              Monitor a repo and Marshal takes the night watch. It re-checks every day, and within the hour when CISA adds a vulnerability or a vendor announces a
              retirement.
            </p>
            <p>
              You hear only about what&apos;s <b className="font-semibold text-ink">new</b> to that repo, with the line, the evidence and the fix. No digest of
              four hundred CVEs.
            </p>
            <ul className="space-y-2 text-[15px]">
              {["Slack and Google Chat", "Signed webhooks (HMAC-SHA256) for your own tooling", "README badge with the repo's grade"].map((x) => (
                <li key={x} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sweep" /> {x}
                </li>
              ))}
            </ul>
          </div>
          <Alerts />
        </div>
      </Section>

      {/* ------------------------------------------------------------ for whom */}
      <Section kicker="Who it's for" title="Built for the people who get paged.">
        <div className="grid gap-10 md:grid-cols-3">
          {[
            ["Engineering", "Know which call breaks before the vendor's date. The line, the replacement that's still live, and the patch.", "No 404s on a Friday."],
            ["Security", "See the vulnerabilities attackers are using, ranked by whether your code reaches them, with CISA KEV and EPSS on every one.", "In 10 popular repos, 87% of vulnerable packages were never imported by the code."],
            ["Engineering leadership", "One grade per repo, a feed of what changed this week, and vendor evidence behind every finding.", "Risk you can show, not a feeling."],
          ].map(([who, what, line]) => (
            <div key={who} className="border-t-2 border-ink pt-5">
              <p className="wide text-[20px] font-semibold">{who}</p>
              <p className="mt-3 text-[15.5px] leading-relaxed text-ink-2">{what}</p>
              <p className="mt-4 text-[14px] font-medium text-ink">{line}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* ------------------------------------------------------------ proof */}
      <Section kicker="Proof" title="Measured on real repos, not promised." sub="We tested the engine on repos that actually had these bugs, and on healthy ones that didn't.">
        <div className="grid gap-px overflow-hidden rounded-[20px] bg-line ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["16 of 21", "repos with an open issue about a rejected parameter: Driftwatch found the bug"],
            ["1", "production finding across 8 healthy, popular LLM repos (and it was real)"],
            ["87%", "of vulnerable packages moved to the bottom because the code never imports them"],
            ["20 / 20", "parameter rules quote-verified against the vendor's own page"],
          ].map(([n, l]) => (
            <div key={n} className="bg-panel p-6">
              <p className="display text-[2.3rem]">{n}</p>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{l}</p>
            </div>
          ))}
        </div>
        <p className="mt-12 text-[15px] font-semibold">It&apos;s already happening in repos you know</p>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-[20px] bg-panel ring-1 ring-line">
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

      {/* ------------------------------------------------------------ feed */}
      <Section id="feed" kicker="Live" title="This week on the watch." sub="What changed in the world your code runs on. Updated hourly.">
        <Feed />
      </Section>

      {/* ------------------------------------------------------------ FAQ */}
      <Section id="faq" kicker="Questions" title="The short answers.">
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium">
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
        <div className="relative overflow-hidden rounded-[24px] bg-stage px-6 py-16 text-white sm:px-14 sm:py-20">
          <div className="grain-dark absolute inset-0" />
          <div className="relative grid gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="min-w-0">
              <h2 className="display max-w-xl text-[2.6rem] text-balance sm:text-[3.8rem]">Your first risk report, on us.</h2>
              <p className="mt-5 max-w-md text-[17px] text-[#c9d2e0]">Most teams are surprised by what&apos;s in theirs. Paste a repo and see in about a minute.</p>
              <div className="mt-9 max-w-xl">
                <RepoInput dark showExamples={false} />
              </div>
            </div>
            <ol className="space-y-6 self-end">
              {[
                ["Minute 1", "A ranked list of what will break and what can be exploited, each with evidence."],
                ["Day 1", "Monitoring on. Mender patches the top three."],
                ["Every day after", "Marshal re-checks within the hour of new exploits and retirements. You hear only what's new."],
              ].map(([t, d], i) => (
                <li key={t} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-4">
                  <span className={cx("mt-1.5 h-3 w-3 rounded-full ring-4", i === 0 ? "bg-signal ring-signal/20" : "bg-sweep ring-sweep/20")} />
                  <span>
                    <span className="block font-semibold">{t}</span>
                    <span className="mt-1 block text-[15px] leading-relaxed text-[#c9d2e0]">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}

function Section({ id, kicker, title, sub, children }: { id?: string; kicker: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto mt-32 max-w-6xl scroll-mt-24 px-4 sm:px-6">
      <p className="flex items-center gap-2 text-[14px] font-medium text-ink-2">
        <span className="h-px w-8 bg-ink-3" /> {kicker}
      </p>
      <h2 className="display mt-4 max-w-3xl text-[2.5rem] text-balance sm:text-[3.6rem]">{title}</h2>
      {sub && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-ink-2">{sub}</p>}
      <div className="mt-12">{children}</div>
    </section>
  );
}

function Moments() {
  const { ref, seen } = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} className="divide-y divide-line border-y border-line">
      {MOMENTS.map((m, i) => (
        <article
          key={m.line}
          className={cx("grid gap-4 py-8 transition-all duration-700 md:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-10", seen ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0")}
          style={{ transitionDelay: `${i * 140}ms`, transitionTimingFunction: "var(--ease-out)" }}
        >
          <p className="flex items-center gap-2 text-[13.5px] text-ink-3">
            <span className={cx("h-2 w-2 shrink-0 rounded-full", m.kind === "break" ? "bg-signal" : "bg-breach")} />
            <span>
              <span className={cx("block font-semibold", m.kind === "break" ? "text-orange" : "text-red")}>{m.kind === "break" ? "Breaks" : "Exploited"}</span>
              {m.when}
            </span>
          </p>
          <p className="wide text-[23px] leading-snug font-semibold tracking-tight">{m.line}</p>
          <div className="text-[15px] leading-relaxed text-ink-2">
            <p>{m.fact}</p>
            <p className="mt-2 font-medium text-ink">{m.cost}</p>
            <a href={m.src.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink">
              {m.src.label} <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
        </article>
      ))}
    </div>
  );
}

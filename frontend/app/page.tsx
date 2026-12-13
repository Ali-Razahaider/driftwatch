"use client";

import { useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, Code2, FileCode2, GitBranch, ShieldCheck, Radio, Plus, Minus } from "lucide-react";
import Link from "next/link";
import { RepoInput } from "@/components/RepoInput";
import { Feed } from "@/components/landing/Feed";
import { AGENTS, FAQ, ISSUES, MOMENTS, STATS } from "@/lib/content";

const CHAPTERS = [
  { title: "A quiet change", description: "Your code hasn't changed. The model behind it has.", label: "An ordinary API call" },
  { title: "An exact finding", description: "Driftwatch connects the vendor's notice to the line that matters.", label: "A breaking change, caught" },
  { title: "A way forward", description: "Understand the impact. Review the patch. Keep shipping.", label: "A small change. A working request." },
];

export default function Landing() {
  const [chapter, setChapter] = useState(1);
  return (
    <div className="story-site">
      <section className="story-hero shell" id="start">
        <div className="hero-intro">
          <a className="release-link" href="#how"><span className="release-icon"><Radio size={13} /></span> A continuous watch for your code <ArrowRight size={14} /></a>
          <h1>Your code stands still.<br /><span>The world doesn’t.</span></h1>
          <p>Catch breaking changes and exploitable dependencies.<br className="desktop-break" /> Before they become your next incident.</p>
          <div className="hero-actions"><a className="action-primary" href="#scan">Scan your repository <ArrowRight size={16} /></a><a className="action-text" href="#how">See how it works <ArrowDown size={15} /></a></div>
          <p className="hero-footnote">Public GitHub repos. Read-only. Your first report is on us.</p>
        </div>
        <div className="story-console">
          <div className="console-topline"><span><Code2 size={16} /> From change to clarity</span><span>Interactive walkthrough</span></div>
          <div className="console-body">
            <div className="chapter-list" aria-label="Explore the walkthrough">
              {CHAPTERS.map((item, i) => <button key={item.title} onClick={() => setChapter(i)} aria-pressed={chapter === i} className={chapter === i ? 'chapter active' : 'chapter'}><span className="chapter-number">0{i + 1}</span><span><strong>{item.title}</strong><small>{item.description}</small></span>{chapter === i && <ArrowRight size={16} />}</button>)}
              <div className="console-caption"><ShieldCheck size={14} /> Your code is read, never run.</div>
            </div>
            <div className="code-scene" aria-live="polite">
              <div className="code-file"><span><FileCode2 size={14} /> app/llm.py</span><span>Illustrative example</span></div>
              <pre aria-label="Example API request"><code><span className="code-line"><i>1</i><span>response = client.chat.completions.create(</span></span><span className="code-line"><i>2</i><span>    model=<b>"gpt-5"</b>,</span></span><span className={`code-line ${chapter === 1 ? 'code-flagged' : chapter === 2 ? 'code-fixed' : ''}`}><i>3</i><span>    {chapter === 2 ? 'max_completion_tokens' : 'max_tokens'}=<em>800</em>,</span>{chapter === 1 && <span className="line-marker">!</span>}</span><span className="code-line"><i>4</i><span>    messages=messages,</span></span><span className="code-line"><i>5</i><span>)</span></span></code></pre>
              <div className={`code-insight insight-${chapter}`}><span className="insight-icon">{chapter === 2 ? <Check size={18} /> : chapter === 1 ? <span>!</span> : <GitBranch size={18} />}</span><div><strong>{CHAPTERS[chapter].label}</strong><p>{chapter === 0 ? 'A familiar parameter. A different model. A change that is easy to miss in review.' : chapter === 1 ? 'This model rejects max_tokens. Every request on this path returns a 400.' : 'Replace max_tokens with max_completion_tokens, then verify the response in your tests.'}</p></div></div>
              <div className="code-bottom"><span>{chapter === 2 ? 'Suggested patch' : chapter === 1 ? 'Parameter compatibility' : 'One commit. Full context.'}</span><span>{chapter === 2 ? '+1 / −1 line' : 'Python'}</span></div>
            </div>
          </div>
        </div>
        <div className="source-strip"><span>Watching the tools you build with</span><div><span>OpenAI</span><span>Anthropic</span><span>Google</span><span>AWS</span><span>GitHub</span></div></div>
      </section>

      <section className="story-section shell problem-section" id="problem">
        <div className="section-index"><span>01</span> The world moves</div>
        <div className="section-heading"><h2>Nothing changed.<br /><span>Until everything did.</span></h2><p>A model retires. A parameter stops working. A library becomes exploitable. The quiet changes are the ones that hurt.</p></div>
        <div className="risk-rows">{MOMENTS.map((moment, i) => <details className="risk-row" key={moment.line}><summary><span className="risk-symbol">{i === 0 ? '404' : i === 1 ? '400' : 'CVE'}</span><span><small>{moment.when}</small><strong>{moment.line}</strong></span><Plus size={19} className="details-plus" /></summary><div className="risk-expansion"><p>{moment.fact}</p><p>{moment.cost}</p><a href={moment.src.url} target="_blank" rel="noreferrer">{moment.src.label}<ArrowUpRight size={14} /></a></div></details>)}</div>
      </section>

      <section className="watch-section" id="how"><div className="shell">
        <div className="section-index"><span>02</span> Get ahead of it</div>
        <div className="section-heading"><h2>A little foresight.<br /><span>A lot less firefighting.</span></h2><p>From the vendor’s words to your exact line of code. One clear path from risk to resolution.</p></div>
        <div className="workflow-grid">
          <article><div className="workflow-visual"><div className="file-stack"><span><FileCode2 size={16} /> app/llm.py <Check size={14} /></span><span><FileCode2 size={16} /> package-lock.json <Check size={14} /></span><span><FileCode2 size={16} /> .github/workflows/ci.yml <Check size={14} /></span></div></div><span className="step-number">01 / Understand</span><h3>Start with your repo.</h3><p>We map models, API calls, runtimes and dependencies at a single commit. Nothing is installed or run.</p></article>
          <article><div className="workflow-visual"><div className="evidence-preview"><span className="evidence-tag">Vendor evidence</span><p>“Once the model is retired, requests to it fail…”</p><a href={MOMENTS[0].src.url} target="_blank" rel="noreferrer">Anthropic deprecations <ArrowUpRight size={13} /></a></div></div><span className="step-number">02 / Connect</span><h3>Find what matters.</h3><p>Verified vendor notices meet your actual usage. Breaking changes and exploited vulnerabilities rise to the top.</p></article>
          <article><div className="workflow-visual"><div className="patch-preview"><div><Minus size={13} /><code>max_tokens=800</code></div><div><Plus size={13} /><code>max_completion_tokens=800</code></div><span><Check size={14} /> A patch for your commit</span></div></div><span className="step-number">03 / Resolve</span><h3>Leave with a next step.</h3><p>Get the exact line, the source and a suggested fix. Ask Mender to explain the impact before you change anything.</p></article>
        </div>
        <details className="agent-directory" id="watch"><summary>Meet the six agents behind the watch <Plus size={18} className="details-plus" /></summary><div>{AGENTS.map(agent => <article key={agent.name}><h3>{agent.name}<span>{agent.role}</span></h3><p>{agent.does}</p></article>)}</div></details>
      </div></section>

      <section className="story-section shell monitoring-section" id="monitoring"><div>
        <div className="section-index"><span>03</span> Stay one step ahead</div><h2>Fix it once.<br /><span>Keep watch, always.</span></h2><p>A scan is a moment in time. Monitoring keeps the picture current. Re-checked daily and within the hour of a new exploit or retirement.</p><Link href="/monitor" className="action-text">Open your watch <ArrowRight size={16} /></Link>
      </div><div className="notification-story"><div className="notification-heading"><Radio size={16} /><span>The watch continues</span></div><div className="notification-step"><span className="timeline-icon"><FileCode2 size={16} /></span><div><strong>A vendor publishes a change</strong><p>Herald reads the source and verifies the evidence.</p></div></div><div className="notification-step"><span className="timeline-icon"><Code2 size={16} /></span><div><strong>Your repository is checked again</strong><p>Marshal compares findings with the previous scan.</p></div></div><div className="notification-step"><span className="timeline-icon last"><Check size={16} /></span><div><strong>Only the new findings reach you</strong><p>The context, the code and the next step.</p></div></div><div className="delivery-channels"><span>In-app</span><span>Slack</span><span>Google Chat</span><span>Webhook</span></div></div></section>

      <section className="proof-section shell" id="proof"><div className="proof-heading"><h2>Evidence over noise.</h2><p>Measured on real repositories.</p></div><div className="proof-grid"><div><strong>16<span>/21</span></strong><p>Repos with known parameter bugs caught in our evaluation.</p></div><div><strong>20<span>/20</span></strong><p>Parameter rules verified against the vendor’s own words.</p></div><div><strong>87<span>%</span></strong><p>Vulnerable packages ranked lower when no direct import was found.</p></div></div><details className="evidence-details"><summary>Explore the context and real-world examples <Plus size={16} className="details-plus" /></summary><div className="supporting-evidence">{STATS.map(s => <p key={s.n}><strong>{s.n}</strong> {s.label} <a href={s.src.url} target="_blank" rel="noreferrer">{s.src.label} <ArrowUpRight size={12} /></a></p>)}{ISSUES.map(([repo,title,url]) => <a key={url} href={url} target="_blank" rel="noreferrer"><span>{repo}</span>{title}<ArrowUpRight size={14} /></a>)}<p className="evidence-note">In the healthy-repository evaluation, Driftwatch raised one production finding across eight popular LLM repos; the finding was real.</p><p className="evidence-note">Reachability is based on static import and call-site matching. No direct usage found does not mean a dependency is safe.</p></div></details></section>

      <section className="story-section shell" id="feed"><div className="section-heading compact"><h2>The world, as it changes.</h2><p>Vendor retirements and newly exploited vulnerabilities. From the sources that matter.</p></div><Feed /></section>

      <section className="faq-section shell" id="faq"><div><h2>A few good questions.</h2><p>The details, before you dive in.</p></div><div>{FAQ.map(([q,a]) => <details key={q}><summary>{q}<Plus size={17} className="details-plus" /></summary><p>{a}</p></details>)}</div></section>

      <section className="closing-section shell" id="scan"><div className="closing-mark"><ShieldCheck size={25} /></div><h2>Know what’s coming.<br /><span>Keep building.</span></h2><p>Your next incident might already have a changelog.</p><div className="closing-input"><RepoInput showExamples /></div><span className="closing-note">No installation. No code execution. Just clarity.</span></section>
    </div>
  );
}

# Design — Driftwatch

## Brief

Driftwatch is continuous monitoring for engineering and security teams. A team of agents watches the vendors, models, runtimes and packages a team's repos depend on, and says which change will cause an outage or a breach, at the exact line, before it happens.

The visitor is a staff engineer, platform lead or AppSec engineer. They're skeptical, they skim, and they trust real data over adjectives. The landing page has one job: get them to paste a repo, and then to turn on monitoring.

## What the references taught us (research, Dec 2026)

| Reference | Borrowed idea (not copied) |
|---|---|
| Olostep | Three-beat "X in. Y out. Z in between." line for how it works; a looping input → output pipeline |
| Genyios | The pain → "now picture…" turn; personified agents with names and roles |
| Socket | A live threat feed on the homepage; an incident banner |
| Aikido | A reachability graph as the visual of a finding; "Built for devs. Trusted by security." persona split |
| Podqi | "Your first report, on us"; a Day 1 / Week 1 / Month 1 onboarding timeline |
| Harvey (launch film) | Restraint: type revealed line by line, full-bleed real UI, slow push-ins, cuts locked to one music track |
| Verta (verta.ai, acquired by Cloudera in June 2024) | verta.ai now redirects to Cloudera's AI product page, which we studied: feature sprawl and thin proof, a negative example. The one idea worth taking is the sticky in-page section nav, which our landing header does with section anchors. verta.com is an unrelated parked domain |
| Profound (Olostep customer) | A scroll-driven statement whose words light up as you read; used as the bridge into the problem section |
| Gumloop (Olostep customer) | Channels shown next to real UI ("meet your team where they work"); our alerts tabs |
| Lumina | lumina.ai and uselumina.com are parked. The likely match is Luminai (luminai.com, YC-backed). Its scroll-lit statement confirms the treatment we took from Profound. Its rotating use-case list (one line lit, the rest faded) and oversized footer wordmark are built: the "What it catches" list and the footer |

## Identity

**Concept: the watch.** In shipping, a watch is the crew on duty while everyone else sleeps. Driftwatch is the crew on duty while the team ships. The signature visual is the **horizon**: a live timeline of real events, both newly exploited CVEs and models about to be retired, drifting toward a "today" line. It is built from the product's own data (`/api/signals`), so the hero is true on the day you visit it.

| Token | Hex | Role |
|---|---|---|
| paper | #F3F4F0 | Page (cool, slightly green grey; not cream) |
| paper-2 | #E9EBE5 | Sunken areas |
| ink | #0F1724 | Text, dark panels (navy-black, the night watch) |
| ink-2 / ink-3 | #4A5361 / #8A92A0 | Secondary text |
| line | #D9DCD4 | Rules |
| signal | #F2A51A | "Will break" (amber: a lamp on the horizon) |
| breach | #E5484D | "Can be exploited" |
| safe | #0E8A74 | Fixed / healthy |
| sweep | #6E8BFF | The watch itself (radar sweep, agent activity) |

**Type**
- Archivo, with its width axis: expanded 112–125 for display, normal width for UI. It reads as instrument or gauge lettering, not a generic geometric sans.
- Geist Mono only for code, repo names and identifiers, which is real code. Never for decoration.
- Scale: 13 / 15 / 17 / 21 / 28 / 40 / 64 / 96.
- Display is set tight at −0.03em; body is 16–17px at 1.6.

**Logo:** a watch-face circle. A sweep hand drawn as a 60° sector is caught mid-turn, and one amber point sits outside the ring (the thing drifting in). Wordmark: lowercase "driftwatch" in Archivo Expanded semibold.

**Rules**
- Colour means state, never decoration: amber breaks, red can be exploited, green is fixed, blue is the watch working.
- One signature motion per view: the horizon in the hero, the live feed on the scan page. Everything else moves only in response to the user.
- Real data everywhere a number appears. Every incident links to its source.
- No numbered markers unless the content is a sequence (the three steps are one).

## The Watch (agent stack)

Eleven implementation agents are folded into six roles a visitor can hold in their head:

| Agent | Role | Was |
|---|---|---|
| **Herald** | Reads every vendor's retirement pages, migration guides and changelogs daily through Olostep; keeps only rules whose quote is still on the page | Librarian |
| **Scout** | Reads the repo at one commit and maps every LLM call, model, runtime, CI action and package | Fetcher + Inventory |
| **Warden** | Checks each call and runtime against Herald's rules: retired, rejected, silently ignored | Breaks + Contracts |
| **Tracer** | Matches packages to advisories (OSV, CISA KEV, EPSS), reads each advisory to find the vulnerable function, and traces whether your code calls it | Advisories + Analyst + Reach |
| **Marshal** | Ranks everything by what breaks first and what is exploitable, writes the verdict, re-checks monitored repos within the hour of new signals, alerts only on what's new | Verdict + notifications + signals |
| **Mender** | Answers questions with your code open, and writes a patch whose replacement is still live | Copilot + Fixer |

## Landing flow (a guided story)

1. **Live bar:** the newest real signal ("CISA added … to its exploited list on 11 Dec").
2. **Hero:** "The ground moves under your code every day." Subhead with what Driftwatch does. Repo input. Below it, the **horizon**: the live timeline of this week's exploited CVEs and upcoming retirements.
3. **Pain:** four moments a team recognises, each a short first-person line with a sourced incident and its cost.
4. **The turn:** "Now picture a watch that never sleeps." Meet the six agents, each with an SVG glyph, a role and a line of what they did on a real scan.
5. **How it works:** "Repo in. Risk out. Watching in between." Three steps (scan → monitor → fix) with the pipeline animated as signals flowing through agents.
6. **Two kinds of risk:**
   - *Will break*: the request inspector (retired, rejected, ignored).
   - *Can be exploited*: a reachability path (package → vulnerable function → your call site → KEV).
7. **Alerts where you work:** tabs showing the real Slack, Google Chat and webhook payloads.
8. **For whom:** engineering, security and leadership each get the outcome they care about.
9. **Proof:** measured recall and precision, the noise cut on vulnerabilities, and real GitHub issues in repos people know.
10. **This week on the watch:** the full live feed.
11. **FAQ.**
12. **CTA:** "Your first risk report, on us." Day 1 / Week 1 / Month 1.

## Repo input

It should feel like starting a watch, not filling a form:
- Accepts `owner/repo`, full GitHub URLs, or `git@` URLs, and normalises them as you type, with a live "✓ github.com/owner/repo" confirmation.
- Shows what will happen ("Scout reads the default branch · nothing runs").
- Has a keyboard hint (⏎).
- Example repos show their avatars.

## Scan page

- **Live:** the six agents as a row of stations. The active one pulses, and each streams its own log lines. A progress line runs across them.
- **Done:** a verdict header; two lanes ("Will break" / "Can be exploited") instead of one mixed list; the detail pane with the request diff or reachability path; Mender docked; and a **Monitor this repo** call to action (Slack, Google Chat or webhook).

## Monitor page (`/monitor`)

- The team's watched repos, each with grade, open risks and last alert.
- The signals feed: what changed in the world and which repos it touched.

## Launch film

`video/` (Remotion) renders `media/driftwatch-launch.mp4`: 104 s, 1080p, with an original score from `video/scripts/music.py`.

**What we took from Harvey.** We studied "Meet Harvey II" frame by frame, not from descriptions. It uses:
- a tactile collage of paper and concrete textures, with film grain;
- textured geometric blocks;
- one recurring symbol (a square with a dot);
- product UI floating in illustrated space, with small chips popping in around it;
- kinetic collage type;
- a new shot roughly every 2.5 s.

Harvey's 4-minute "Platform Overview" can't be downloaded (YouTube 403), and its storyboard frames came through partly corrupted. The readable parts show a UI-led product walkthrough on light backgrounds, "Think / Research / Draft" title cards, and a "700+" stat card. Our film's product section follows the same structure.

**How our film adapts it.**
- Grain over every frame.
- Hatched and ringed geometry drifting with parallax.
- Our dial as the recurring symbol, with real finding chips around it.
- Chips around each product shot.
- Camera pushes inside the screen recordings.
- Letters that settle from mixed widths.

The palette and type stay Driftwatch's own.

**Score.** 100 BPM in A minor. The intro carries on its own, then a riser, a short silence, and a beat drop at 34 s as the logo lands. It resolves on the end card. Levels were checked numerically: intro around 0.06 RMS, gap 0.01, drop 0.11.

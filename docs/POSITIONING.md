# Positioning — Driftwatch (v3)

**One line:** The ground moves under your code every day. Driftwatch watches it.

**Category:** continuous dependency-risk monitoring for engineering and security teams. It sits next to Dependabot, Snyk and Socket, not against them.

**The problem, in the team's words:** "Nobody on the team is watching all of it." Vendors retire models and change what they accept every few months. Exploits now land the day a bug is published (29% of 2025 KEVs). Big teams split ownership, so the quiet changes fall between them.

**Two kinds of risk, one ranked list:**
- **Will break:** retired or rerouted models, rejected or silently ignored parameters, runtimes and CI actions past end of life.
- **Can be exploited:** CISA KEV entries and vulnerabilities your code reaches.

**Why us:**
- No major security platform reads the model and parameters each LLM call sends.
- Small open-source model-deprecation checkers exist, but none combines that with runtime and Actions end of life, KEV, and reachability.
- Every finding carries the vendor's quote.
- Re-checks happen within the hour of a new signal.

**Who:**
- Engineering ("no 404s on a Friday").
- Security ("what attackers use, ranked by reach").
- Engineering leadership ("risk you can show").

**Proof we lead with:** 16/21 recall on repos that had the bug; 1 production finding on 8 healthy repos; 87% of vulnerable packages de-prioritised because the code never imports them; 20/20 rules quote-verified.

**Sourced stakes:**
- Equifax: 147M people, up to $425M (FTC).
- ShadowRay: "almost a billion USD" of AI compute at risk (Oligo).
- Verizon DBIR 2026: 31% of breaches start with exploitation.
- IBM 2025: $10.22M average US breach.

---

## Earlier positioning (v2, kept for history)

# Positioning (v2)

Method: obviously-awesome (canvas), storybrand-messaging (SB7 + one-liner), made-to-stick (SUCCESs), influence-psychology (honest proof).
Working product name: **Defuse** (a rename is proposed at the end of the v2 journey; the positioning does not depend on it).

## One-liner
We help teams shipping AI features catch the vendor changes that break their LLM calls — retired models, rejected and
silently ignored parameters — before users do, with the fix already written.

## Positioning statement
For teams shipping AI features, [product] is the contract check for your LLM calls. It reads every call to OpenAI,
Anthropic and Gemini in your code, checks the model and parameters against each vendor's current rules, and shows the
exact line, the vendor's own words and a patch. Unlike Dependabot and Snyk, which watch package versions, it checks the
strings your code sends.

## Canvas
| Component | Answer |
|---|---|
| Competitive alternatives | Finding out in production; reading changelogs by hand; grep; gateways with drop_params/fallbacks; hand-written contract tests; Dependabot/Snyk |
| Unique attributes | Call-site analysis of model + parameters; verified vendor rules for retired, rejected and silently-ignored settings with per-platform dates; agent that reads the repo and writes a patch to a live target |
| Value themes | 1. No 404s or 400s from vendor changes. 2. No settings that silently stopped working. 3. Fixed in minutes, with evidence. |
| Best-fit customers | Teams calling OpenAI/Anthropic/Gemini directly from Python/TS on GitHub; maintainers of AI agents and frameworks |
| Market category | Subcategory of dependency checking: "contract checks for LLM calls" |
| Relevant trend | Model churn every few months; reasoning models rejecting classic sampling params; vendors moving to versioned APIs (Anthropic 2026-10-21) |
| Proof points | OpenClaw (100% failure from one renamed param), LobeHub temperature fix, Wallaby 13-day silent drop, 813 GitHub issues in 2026 for the max_tokens rename alone; findings in gemini-cli, openai-quickstart, browser-use |

## StoryBrand
- **Hero:** an engineer shipping an LLM feature who wants it to keep working.
- **Problem:** external — 404s, 400s and ignored settings; internal — "I can't keep up with every vendor's docs";
  philosophical — a dependency this important shouldn't be checked by nothing.
- **Guide:** empathy ("your LLM call is a dependency too") + authority (vendor quotes, real incidents, real repos).
- **Plan:** Paste a repo → See what will break → Ship the fix.
- **CTA:** Scan a repo (direct) · See an example report (transitional).
- **Failure:** OpenClaw's GPT-5.2 outage; text-davinci-003 404s; a gateway silently dropping a parameter for 13 days.
- **Success:** your LLM calls change on your schedule, not your vendor's.

## Key messages (made-to-stick)
| Surface | Message | SUCCESs notes |
|---|---|---|
| Hero | "Your LLM calls are dependencies. Nothing checks them." | Simple, unexpected; core idea in 8 words |
| Proof | "One renamed parameter. 100% of requests failed." (OpenClaw) | Concrete, credible, story |
| Mechanism | "Retired. Rejected. Silently ignored." | Simple, three concrete states |
| Report | Each finding: what changed, the line, the vendor's words, the fix | Concrete, credible |

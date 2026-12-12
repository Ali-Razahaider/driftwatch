# Product

Method: continuous-discovery (opportunity solution tree), inspired-product, lean-startup, lean-ux, hooked-ux, improve-retention.

## Desired outcome
Teams ship LLM features that don't break on a vendor's schedule. Product metric: activated scans (see METRICS.md).

## Opportunity solution tree
- **Outcome:** fewer production failures caused by AI provider changes
  - Opportunity: "I don't know a model I use is being retired" → Solution: retirement matching per platform ✅ (v1)
  - Opportunity: "A newer model rejects a parameter my code sends" → Solution: **rejected-parameter checks per call site** (v2)
  - Opportunity: "A setting silently stopped working" → Solution: **silent-change checks** (ignored params, rerouted models) (v2)
  - Opportunity: "My code reads the response in a way the new model breaks" → Solution: response-shape checks, e.g. `content[0].text` with thinking-first models (v2)
  - Opportunity: "I don't know what to change or what it'll affect" → Solution: agent reads repo + verified patch ✅
  - Opportunity: "I only find out by scanning manually" → Solution: watch + alert on new vendor rules affecting my repo (v2: built, hidden)

## Riskiest assumptions (lean-startup) and how we test them
| # | Assumption | Test | Pass bar |
|---|---|---|---|
| 1 | Popular AI repos contain rejected/silent parameter issues, not only retired models | Run v2 analyzer on the 41-repo set | ≥ 25% of repos with a verified contract finding |
| 2 | Findings are precise enough to trust | Manually verify 30 random v2 findings | ≥ 90% correct |
| 3 | Developers act on a finding when shown one | Explain / Suggest-a-fix click-through on reports | ≥ 30% of reports with findings |
| 4 | Teams will pay for continuous checks (CI + alerts) | Waitlist + price test on the "Watch" CTA | qualitative; 10 teams in first launch week |

## Hook (hooked-ux) and behaviour (improve-retention, B=MAP)
- Trigger: external — a vendor announces a change that matches your repo (alert); internal — "will my LLM calls survive?"
- Action: open the report (one click from the alert; no sign-in) — ability high.
- Variable reward: what's ticking in *your* code, with the exact line; the fix already written.
- Investment: watch the repo / add the CI check — makes the next trigger arrive.

## Outcome roadmap
| Outcome/problem | Job served | Priority | Status |
|---|---|---|---|
| Rejected-parameter checks (OpenAI reasoning models, Claude Opus 5.5 / API 2026-10-21, Gemini 3.x) | Functional | P0 | v2 |
| Silent-change checks (ignored sampling params on Gemini 3.6+, rerouted retired models) | Functional/emotional | P0 | v2 |
| Response-shape check (`content[0].text` on thinking-first Claude models) | Functional | P1 | v2 |
| New identity, logo and UI | Emotional/social | P0 | v2 |
| CI check (GitHub Action) | Little Hire | P1 | next |
| Watches + alerts (built) | Little Hire | P1 | hidden until launch |
| Private repos via GitHub App | Best-fit expansion | P2 | later |

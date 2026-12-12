# wondel.ai skills ledger

Every skill in the wondel.ai collection (MIT), and what it changed in this product. **Applied** means it produced a decision or an artifact you can point to. **Partly** means it was used for a review but not run end to end. **N/A** gives the reason.

## Metaskills

| Skill | Status | Where it shows |
|---|---|---|
| improve-app | Applied | v2 plan: reframe the problem (contracts), measure recall and precision, then redesign. EXPERIMENTS.md |
| improve-business | Applied | CUSTOMER, STRATEGY, OFFER, METRICS |
| improve-website | Applied | Landing rewritten around one claim, proof section, sourced incidents |
| create-website | Applied | Two pages only: landing and scan |
| conversion-optimization | Applied | Input above the fold, example repos one click away, example report link, CTA repeated at the end |
| improve-code-quality | Applied | Contract engine split into small functions with tests (43) |
| design-code-architecture | Applied | ARCHITECTURE.md: agents as pipeline stages, separate bulk queue |
| architecture-optimization | Partly | Bulk queue split and repo cache; no load test yet |
| remove-technical-debt | Partly | Parked pages deleted; old fuse animations still in CSS |
| grow-app / grow-website / grow-business | Partly | MARKETING.md plan; nothing launched yet |
| create-app / create-business | N/A | The product already existed; used improve-* instead |

## Product and strategy

| Skill | Status | Where it shows |
|---|---|---|
| jobs-to-be-done | Applied | CUSTOMER.md: "change models without breaking production" |
| mom-test | Applied | Evidence came from what people already did (filed issues, wrote postmortems), not from asking opinions |
| continuous-discovery | Applied | Opportunity solution tree in PRODUCT.md |
| inspired-product | Applied | Riskiest assumptions with pass bars before building |
| lean-startup | Applied | E1–E3 in EXPERIMENTS.md each had a bar set before running |
| lean-analytics | Applied | One metric that matters: activated reports ≥ 30% |
| lean-ux | Applied | Hypothesis-first redesign of the scan page (inbox + detail) |
| design-sprint | Partly | Compressed: map, sketch, decide, prototype, test on real repos |
| good-strategy-bad-strategy | Applied | Kernel in STRATEGY.md: diagnosis = LLM calls are unmanaged dependencies |
| blue-ocean-strategy | Applied | ERRC grid: eliminate CVE noise, create contract checks |
| crossing-the-chasm | Applied | Beachhead: teams shipping LLM features on 2+ vendors |
| cold-start-problem | Applied | Atomic network = one repo; public reports seed it |
| obviously-awesome | Applied | POSITIONING.md: category "contract checks for LLM calls" next to Dependabot, not against it |
| 37signals-way | Applied | Cut API, watches, boards and reports from the MVP UI |
| monetizing-innovation | Applied | Willingness-to-pay framing in OFFER.md |
| hundred-million-offers | Applied | Value equation in OFFER.md |
| traction-eos | N/A | Team operating system; solo project |
| negotiation | N/A | No negotiation in scope |

## Marketing and persuasion

| Skill | Status | Where it shows |
|---|---|---|
| storybrand-messaging | Applied | Hero: the engineer is the hero, the vendor change is the villain, the scan is the plan |
| one-page-marketing | Applied | MARKETING.md |
| contagious | Applied | Shareable report per repo; "it's already happening in repos you know" uses social currency |
| made-to-stick | Applied | One concrete story per failure mode (OpenClaw 100% failure, 13-day silent drop) |
| influence-psychology | Applied | Social proof from real issues; authority from vendor quotes. No fake urgency |
| cro-methodology | Applied | Removed nav clutter; one action per section |
| scorecard-marketing | N/A | Lead-gen quizzes; the scan already is the scorecard |
| predictable-revenue | N/A | Outbound sales; pre-revenue |

## Design

| Skill | Status | Where it shows |
|---|---|---|
| refactoring-ui | Applied | DESIGN.md: grey scale, one accent, spacing scale, depth through rings not shadows |
| web-typography | Applied | Geist display at −0.045em, body 16–18px, line length under 80 characters |
| ux-heuristics | Applied | Status always visible (live scan feed), keyboard j/k, plain-language errors |
| microinteractions | Applied | Request inspector annotation sequence; count-up metrics; FAQ rotation |
| design-everyday-things | Applied | Request diff "what you send vs what the model accepts" maps the finding to the fix |
| top-design | Applied | One signature moment (the inspector); everything else quiet |
| steve-jobs-design-review | Applied | Cut report/board pages; one headline per scan |
| hooked-ux | Partly | Trigger = vendor change, action = scan; watches (the habit loop) hidden for MVP |
| improve-retention | Partly | Re-scan diff ("new since last scan") exists; no notifications yet |
| ios-hig-design | N/A | No native app |

## Engineering

| Skill | Status | Where it shows |
|---|---|---|
| clean-code | Applied | Small named functions in the contract engine; comments say why |
| software-design-philosophy | Applied | Deep module: `check_file(rel, text, rules, sdk_versions)` hides all detection |
| pragmatic-programmer | Applied | Tests next to each precision fix; no broken windows left in the engine |
| refactoring-patterns | Applied | Raw-HTTP detection extracted, payload window extracted |
| working-with-legacy-code | Applied | Characterisation tests before changing dynamic-call rules |
| technical-documentation | Applied | README, ARCHITECTURE, EXPERIMENTS |
| release-it | Applied | Download deadline, per-model LLM cooldowns, retries with backoff, Olostep credit cap, bulk queue isolation |
| harness-audit | Partly | Copilot loop capped at 8 rounds, tool results truncated; no formal audit report |
| high-perf-browser | Partly | Static landing, fonts via next/font, no client fetch on landing; not measured with Lighthouse |
| system-design / ddia-systems | Applied | Postgres as source of truth, Redis for queues and SSE, recent scans reused for 10 minutes, every result pinned to a commit |
| clean-architecture / domain-driven-design | Partly | Scanner is pure (no DB); tasks hold side effects. No formal bounded contexts |
| team-topologies | N/A | Solo project |

## People

| Skill | Status | Reason |
|---|---|---|
| high-output-management, drive-motivation | N/A | Managing people; solo project |

# Strategy

Method: good-strategy-bad-strategy (kernel), blue-ocean-strategy (ERRC), crossing-the-chasm, cold-start-problem, 37signals-way.

## Diagnosis
An LLM call is a hand-assembled contract — model ID, parameters, response shape — against an API that now changes monthly.
Vendors announce changes on docs pages with dates that differ per platform, and newer models reject or silently ignore
parameters older code sends. Dependency tooling sees package versions, not these contracts, so the breakage is found in
production: 404s, 400s that look retryable, or settings that quietly stop working.

## Guiding policy
Treat the LLM call as a dependency. Check every call site statically against verified vendor rules, show the exact line with
the vendor's own words, and hand over a fix that targets something still live.

## Coherent actions
1. Contract rules dataset from vendor docs, read daily with Olostep: **retired** (model shut down), **rejected** (parameter
   returns 400 for that model), **silent** (rerouted model or ignored parameter). Every rule carries a verified quote.
2. Call-site analyzer for OpenAI, Anthropic and Gemini SDKs in Python and TypeScript: find the model and parameters of each
   call and match them against the rules.
3. An agent that reads the repo to confirm impact and writes a patch that applies to the scanned commit.
4. Keep dependency security as a supporting lane, ranked by exploitation and reachability, never the headline.
5. Distribution through proof: findings in famous repos, a shareable grade, and later a CI check.

## Blue ocean (ERRC)
| Eliminate | Reduce | Raise | Create |
|---|---|---|---|
| CVE dumps nobody reads; dashboards; sign-up | Setup to zero (paste a repo); alert volume (87% of dependency alerts deprioritised) | Evidence (vendor quote per finding); precision (exact call sites); fix quality (verified patch) | LLM contract checks: rejected and silently ignored parameters, platform-specific retirements; an agent that reads your repo |

## Crossing the chasm
- Visionaries: maintainers of AI agents and frameworks (they've been burned in public: OpenClaw, LobeHub).
- Beachhead (pragmatists): product teams with LLM features in production on OpenAI/Anthropic/Gemini, Python or TS, GitHub.
- Whole product for the beachhead: scan → explain → patch → CI check → alert on new vendor changes.

## Cold start
Not a network product. The compounding asset is the verified rules + advisory-reading cache: every scan and every vendor page
read makes the next scan faster and more precise.

## Build less (37signals)
Two pages. No accounts. One primary action. Everything else (API, watches, dataset pages) stays built but hidden until the
core loop proves itself.

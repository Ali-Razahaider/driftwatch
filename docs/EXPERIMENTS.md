# Experiments

Each experiment states the assumption, the pass bar set before running it, and the result. Raw data lives outside the repo; commands are reproducible from the engine (`backend/app/scanner/contracts.py`).

## E1 — Is "LLM call contract drift" a real, growing problem?

**Assumption:** engineers hit model/parameter breakage often enough to file issues about it, and it is growing.
**Bar:** at least 2× year-over-year growth in at least two failure modes.
**Method:** GitHub issue search counts, 2025 vs 2026 (to 13 Dec).

| Failure mode | 2025 | 2026 |
|---|---:|---:|
| Anthropic `not_found_error` for a Claude model (retired) | 75 | 739 |
| OpenAI "model has been deprecated" | 176 | 558 |
| `max_tokens` unsupported, use `max_completion_tokens` (rejected) | 367 | 813 |
| temperature not supported for model (rejected) | 251 | 326 |
| Gemini "not found for API version" | 287 | 393 |

**Result: pass.** Retirement and parameter rejection both more than doubled. Incidents read in full: OpenClaw (100% of GPT-5.2 requests failed on `max_tokens`), Wallaby (a dropped `reasoning_effort` went unnoticed for 13 days).

## E2 — Does the engine find the bug in repos that actually had it? (recall)

**Assumption:** static reading of LLM calls catches the real-world bug.
**Bar:** ≥ 60% of in-scope repos caught in production code or tests.
**Set:** 30 repos with an open GitHub issue about `max_tokens` or `temperature` rejection (Nov–Dec 2026).

| Bucket | Repos |
|---|---:|
| Out of scope (Swift, Kotlin, Rust, PHP, C++) | 7 |
| Already fixed at HEAD | 2 |
| **In scope** | **21** |
| Caught in production code | 10 |
| Caught, but only in tests | 6 |
| Missed (calls built through in-house wrappers or proxies) | 5 |

**Result: pass, 16/21 (76%).** Rounds of fixes that got here:

1. Raw HTTP payloads posted to `/chat/completions` (httpx, fetch, requests) were invisible. Added, scoped to the payload's own object literal.
2. Anthropic payloads sit next to OpenAI ones in multi-provider code and *require* `max_tokens`. Excluded by inspecting the enclosing object, not a line window.
3. OpenAI's temperature rule had no official quote. Found it in Microsoft's reasoning-model page ("Reasoning models other than GPT-6 Astra don't support the following parameters"). Scoped to o-series and GPT-5.x, because the GPT-6 tables on the same page list temperature as supported.

## E3 — Does it stay quiet on healthy, popular repos? (precision)

**Bar:** no false "rejected" findings; at most one questionable production finding per 5 repos.
**Set:** browser-use, vercel/chatbot, dspy, gpt-researcher, khoj, openai-agents-python, open_deep_research, pydantic-ai.

| Before fixes | After |
|---|---|
| 4 production findings, including Groq and Hugging Face clients treated as OpenAI (plus, in the recall set, a `match` statement on a stop reason) | 1 production finding (khoj: a config-driven OpenAI call sends `max_tokens`; true, labelled "breaks on model switch") |

**Result: pass.** Fixes: config-driven calls are flagged only when the file imports the OpenAI SDK and no other provider SDK; `case`/comparison lines are not payloads; files that mention `max_completion_tokens` already choose per model and are skipped.

## E4 — Are the rules trustworthy?

Every contract rule carries a quote that must appear on the vendor page, re-read via Olostep. **20/20 rules verified** (OpenAI via Microsoft Learn, Anthropic migration guides and API version notes, Gemini 3.6 release notes). Rules whose quote disappears stop being used.

## Next experiments

- **Activation:** % of first scans where the user opens a finding and asks the agent (bar: 30%, see METRICS.md).
- **Wrapper calls:** follow one hop from a wrapper (`run_prompt(..., max_tokens=)`) to the client it calls; would recover 3 of the 5 misses.
- **Swift/Kotlin:** 4 of 7 out-of-scope repos were mobile apps calling OpenAI-compatible endpoints directly.

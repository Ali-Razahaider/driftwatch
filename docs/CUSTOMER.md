# Customer

Method: jobs-to-be-done, mom-test (evidence from past behaviour, not opinions), continuous-discovery.
Evidence base: GitHub issue search (exact vendor error strings, 2025 vs 2026), postmortems and threads read with Olostep.

## Job Statement
When I'm shipping or maintaining a feature that calls an AI provider, I want to know before my users do when the provider's
changes will break or silently alter my calls, so I can fix it on my own schedule and keep the feature trustworthy.

## Job Dimensions
| Dimension | The job | Where today's tools underdeliver |
|---|---|---|
| Functional | Keep every LLM call valid: model exists, parameters accepted, response parsed correctly | Nothing checks the call itself; failures surface as 400/404 in production or as silently ignored settings |
| Emotional | Not be the person paged at 2am because a vendor changed something | Vendor notices arrive as docs pages and emails; nobody reads them all |
| Social | Look competent to users and maintainers ("we caught it before it shipped") | Fixes happen reactively, in public issue threads |

## Evidence (past behaviour, not opinions)
| Signal | 2025 | 2026 | Source |
|---|---|---|---|
| Issues with Anthropic `not_found_error` for a Claude model | 75 | 739 | GitHub search |
| Issues with OpenAI "model has been deprecated" | 176 | 558 | GitHub search |
| Issues with "max_completion_tokens" + "Unsupported parameter" | 367 | 813 | GitHub search |
| Issues with "temperature … is not supported with this model" | 251 | 326 | GitHub search |
| OpenClaw: one renamed parameter → 100% failure on GPT-5.2, retries and fallbacks all fail | — | Apr 2026 | dev.to/oolongtea2026, openclaw#62130 |
| LobeHub PR: "strip temperature/top_p for Claude Opus 4.7" | — | 2026 | github.com/lobehub/lobehub/pull/13909 |
| Gateway silently dropped `reasoning_effort` for 13 days | — | Sep 2026 | wallabytoken.com postmortem |
| "A parameter disappeared. Thousands of pipelines broke." | — | 2026 | dev.to/fagundesv |

**Big Hire vs Little Hire.** Big Hire: first scan of a repo after a vendor announcement or an incident. Little Hire: the alert
that a model or parameter you use is about to change — that is where habit and willingness to pay live.

## Competing Alternatives
| Alternative | Why hired | Weakness |
|---|---|---|
| Find out in production (non-consumption) | Zero effort until it breaks | 404/400 outages, silent quality changes, 13-day misdiagnoses |
| Read vendor changelogs and emails | Authoritative | Dozens of pages, different dates per platform, easy to miss |
| `grep` for model names | Free, fast | Misses parameters and platform-specific dates; no evidence; no fix |
| Gateways with `drop_params` / fallbacks (LiteLLM, OpenRouter, Vercel) | Keeps requests flowing | Can silently drop the parameter you rely on; fallback chains fail identically on 400s |
| Contract tests / nightly canaries | Catch breakage in CI | Must be written and maintained per call; most teams don't |
| Dependabot / Snyk | Already installed | Watch package versions; a model ID or parameter is a string in code, invisible to them |
| Small trackers (Model Graveyard, deprecations-rss) | Dates in one place | Don't look at your code, don't cover parameters |

## Best-fit customers
Teams that call OpenAI, Anthropic, Gemini or Bedrock directly from Python or TypeScript, with code on GitHub — especially
maintainers of AI frameworks and agents (their users inherit every broken default). Not a fit yet: private-only repos,
teams fully behind a managed gateway with strict model pinning.

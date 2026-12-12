# Defuse

**Your LLM calls are dependencies. Nothing checks them.**

Vendors retire models and change what each model accepts every few months. Your code finds out in production. Defuse reads every call to OpenAI, Anthropic and Gemini in a GitHub repo and flags three kinds of break, at the exact line, with the vendor's own words and the fix:

- **Rejected.** A newer model refuses a parameter your code sends (`max_tokens` on GPT-5 and o-series, `temperature` on Claude Opus 5.5). Every request returns 400.
- **Silently ignored.** The request succeeds but the setting does nothing (`temperature` on Gemini 3.6+). No error.
- **Retired.** The model is shut down or rerouted. Every request returns 404, or a different model answers.

It also flags retired runtimes and CI actions, and only the dependency vulnerabilities that matter (exploited in the wild, or called by your code). An agent reads your repo at the scanned commit to explain each finding and write the patch.

Built for the Olostep hackathon. Every vendor page, changelog and advisory Defuse reads comes through Olostep.

---

## Why this matters

| Evidence (GitHub issues) | 2025 | 2026 |
|---|---:|---:|
| `max_tokens` rejected, use `max_completion_tokens` | 367 | 813 |
| Anthropic `not_found_error` for a Claude model | 75 | 739 |
| OpenAI "model has been deprecated" | 176 | 558 |
| temperature not supported for model | 251 | 326 |

Does it catch the real thing? Of 21 in-scope repos with an open issue about exactly these errors, Defuse finds the problem in 16 (76%). On 8 popular, healthy LLM repos it raises one production finding. Method and misses: [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

Every contract rule quotes the vendor page it comes from (OpenAI reasoning models via Microsoft Learn, Anthropic migration guides and API versions, Gemini 3.6 notes). Rules are re-read through Olostep and dropped if the quote disappears.

## Product

Two pages, nothing else:

| | |
|---|---|
| **Landing** (`/`) | The pitch: a request inspector showing the three failure modes, sourced incidents, real GitHub issues, a replay of a real scan and of the agent at work. |
| **Scan** (`/scan/{id}`) | Live progress (eight agents, log) → report: grade, verdict, a "Fix first / Lower priority" inbox, and for each finding: why it matters, a request diff (what you send vs what the model accepts), the exact lines, vendor evidence, the fix, a verified patch, and an agent that reads your repo to explain it. |

**The agent** has tools to search, read and list files in the scanned repo at the exact commit, read findings, write patches (the Fixer), look up the retirement dataset, check packages against OSV/CISA KEV/EPSS, and search or read the live web through Olostep. It explains what a finding is, why it matters, the evidence, and the fix, and it checks that any replacement it suggests isn't retired too.

**Under the hood (kept for launch, not exposed in the UI):** retirement dataset API, change feed + RSS, State of the stack report, watches with Slack/Google Chat/signed webhooks, API keys and `/api/v1`, status endpoint. See `/api/docs`.

Positioning and messaging: [docs/POSITIONING.md](docs/POSITIONING.md).

## How Olostep is used

| Olostep feature | Where | What for |
|---|---|---|
| **Scrapes** (`/v1/scrapes`, markdown) | Librarian agent | Reads vendor retirement pages (OpenAI, Anthropic, Gemini, Vertex, Mistral, Cohere, Groq, Bedrock, Lambda, GitHub), including JS-heavy ones that block plain HTTP |
| **Batches** (`/v1/batches` → items → `/v1/retrieve`) | Daily dataset refresh | Fetches every source page in one batch; only pages whose content hash changed are re-read by the LLM |
| **Scrapes** | Analyst agent | When an advisory's text is too thin, reads its reference page (GitHub advisory, fix commit) to find the vulnerable function |
| **Searches** (`/v1/searches`) | Copilot `web_search` | Live web search for changelogs, issues, release notes |
| **Answers** (`/v1/answers`) | Copilot `ask_web` | Cited synthesis across sources |
| **Scrapes** | Copilot `read_page` | Read any URL the user or agent picks |
| **Webhooks** | `/api/internal/olostep-webhook` | Batch completion triggers processing when a public URL is configured |

Every call goes through one client with a hard credit budget (Redis), retries with backoff, and a usage ledger (`api_usage` table, `/api/stats/usage`). Copilot has a per-answer credit cap.

## Architecture

```
Caddy :8090 ─┬─ /api/* → FastAPI (4 workers): scans, reports (SSE), dataset, copilot (SSE), API keys, watches, badges
             └─ /*     → Next.js 16 (React 19, Tailwind 4)

Celery workers (Redis broker)
  worker-scan  queue scan   Fetcher → Inventory → Breaks → Contracts → Advisories → Analyst → Reach → Verdict
  worker-web   queue web    Olostep scrapes/batches, watch deliveries
  worker-llm   queue llm    Librarian (vendor page → verified rows)
  beat                      daily dataset batch refresh, daily watches, housekeeping
Postgres 16: dataset, advisories cache, scans, findings, events, chats, keys, watches, usage ledger
Redis 7: broker, pub/sub for live events, rate limits, locks, caches, Olostep credit cap
```

Full write-up: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

**Precision rules** (learned from the 99-repo study): model IDs only match as quoted string literals; comments and docs are ignored; tests/examples are reported separately; hard-coded defaults rank above mentions; the same ID can retire on different dates per platform (Gemini API vs Vertex AI), so the file's context decides; word-like IDs (e.g. Cohere's `command`) are ignored; every dataset row's quote is verified against the vendor page before it is shown.

**Safety**: repos are streamed with size and file caps, only text files are written, paths are normalised (no traversal, no symlinks), nothing is installed or executed, and the snapshot is deleted after the scan.

## Run it

Requirements: Docker with Compose.

```bash
cp .env.example .env      # add OLOSTEP_API_KEY and GEMINI_API_KEY (free: aistudio.google.com)
docker compose up -d      # postgres, redis, migrate, api, 3 workers, beat, flower, web, caddy
open http://localhost:8090
```

The first start seeds 13 vendor sources. Build the dataset (≈13 Olostep credits):

```bash
curl -X POST "http://localhost:8090/api/internal/refresh?force=true" -H "X-Internal-Secret: $INTERNAL_SECRET"
```

Flower (task monitor): http://localhost:5556 · OpenAPI: http://localhost:8090/api/docs

**Tests**: `docker compose run --rm --no-deps -v $PWD/backend/tests:/app/tests api sh -c "pip install pytest && pytest -q tests"`

## Project layout

```
backend/app/
  olostep/client.py     Olostep client: scrapes, batches, retrieve, searches, answers, schedules; credit cap + ledger
  llm/client.py         OpenAI-compatible multi-provider client (Gemini, OpenRouter): fallbacks, rate limits, structured output, tools
  agents/               librarian (dataset), analyst (advisories), copilot (chat agent + tools)
  scanner/              repo (safe fetch), inventory (lockfiles), breaks (matcher), vulns (OSV/KEV/EPSS), reach, paths
  tasks/                scan pipeline, knowledge (dataset refresh), notify (watches)
  routers/              scans (+SSE, badge), dataset, chat, developer (keys, v1, watches), system
  agents/fixer.py       patch proposals verified against the scanned commit
  tasks/report.py       State of the stack (curated repos, weekly)
frontend/               Next.js app: landing (the pitch) and the scan/report workspace with the agent
docker-compose.yml      the whole stack
```

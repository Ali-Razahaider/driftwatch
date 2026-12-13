# Driftwatch

**The ground moves under your code every day. Driftwatch watches it.**

Continuous monitoring for engineering and security teams. Six agents watch everything your repos depend on, and tell you which change will cause an outage or a breach, at the exact line, before it happens:

- **What will break.** LLM models retired or silently rerouted. Parameters a newer model rejects (400) or silently ignores. Runtimes and CI actions past end of life. Each finding comes with the vendor's own words.
- **What can be exploited.** Dependency vulnerabilities on CISA's exploited-in-the-wild list, or ones your code actually reaches. The rest is ranked low.

Monitor a repo and the Watch re-checks it daily, and within the hour when CISA adds a vulnerability or a vendor announces a retirement. You hear only about what's new (in-app, Slack, Google Chat, or a signed webhook).

**Frontend:** http://localhost:8090 · **Launch film:** `media/driftwatch-launch.mp4` (also `demo-video/`) · **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

Built for the Olostep hackathon. Every vendor page and changelog Driftwatch reads comes through Olostep.

## The Watch

| Agent | Job |
|---|---|
| **Herald** | Reads vendor notices daily through Olostep and keeps rules only while the vendor's quote is on the page |
| **Scout** | Maps every LLM call, model, runtime, CI action and package at one commit |
| **Warden** | Catches what will break: retired, rejected, silently ignored, end of life |
| **Tracer** | Finds what can be exploited: KEV, EPSS, the vulnerable function, and whether your code reaches it |
| **Marshal** | Ranks and grades. Hourly signals re-check monitored repos; it alerts only on what's new |
| **Mender** | Explains each finding with your code open, and writes a verified patch |

## Why this matters

| | |
|---|---|
| Breaches that start with an exploited vulnerability | **31%** (Verizon DBIR 2026) |
| Vulnerabilities exploited on or before the day they were published (2025) | **29%** (VulnCheck) |
| Average cost of a breach in the US | **$10.22M** (IBM 2025) |
| GitHub issues in 2026 with Anthropic `not_found_error` / `max_tokens` rejected | **739 / 813** (2025: 75 / 367) |

**Does it catch the real thing?**
- **Recall:** of 21 in-scope repos with an open issue about exactly these errors, Driftwatch finds the problem in 16 (76%).
- **False alarms:** on 8 popular, healthy LLM repos it raises one production finding, and that one is real.
- **Noise:** across 10 popular repos, 87% of vulnerable packages are never imported by the code, so they're ranked low.

Method and misses are in [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

## Product

| Page | What it does |
|---|---|
| **Landing** (`/`) | A guided story: the live horizon (this week's newly exploited CVEs and upcoming shutdowns, from the product's own feeds), sourced incidents, the Watch, how it works, both kinds of risk, alerts, proof, and the live feed. |
| **Scan** (`/scan/{id}`) | Live: the agents as stations, each streaming its own work. Done: grade and verdict, then "Will break" and "Can be exploited" lanes, plus lower priority. Each finding shows why it matters, a request diff or reachability path, the lines, the vendor's words, the fix, a verified patch, and Mender. It also has **Keep watching this repo**. |
| **Monitor** (`/monitor`) | Your watched repos with grade, last check and alerts, next to what changed in the world. |

Also available: `/api/signals` (live feed), the retirement dataset API, an RSS change feed, README badges, `/api/v1` with API keys, and `/api/docs`.

Positioning and messaging: [docs/POSITIONING.md](docs/POSITIONING.md). Design: [docs/DESIGN.md](docs/DESIGN.md).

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
  worker-scan  queue scan   Scout → Warden → Tracer → Marshal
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

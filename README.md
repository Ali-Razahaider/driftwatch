# Driftwatch

**The ground moves under your code every day. Driftwatch watches it.**

Driftwatch monitors your repos for engineering and security teams. Six AI agents watch everything your code depends on and tell you which change will cause an outage or a breach. You get the exact line, the vendor's own words and the fix, before it happens.

- **What will break.** LLM models that are retired or silently rerouted. Parameters a newer model rejects (HTTP 400) or quietly ignores. Runtimes and CI actions past end of life.
- **What can be exploited.** Dependency vulnerabilities on CISA's exploited-in-the-wild list, or ones your code actually calls. Everything else is ranked low.

Turn on monitoring for a repo and Driftwatch re-checks it every day, and within the hour of CISA adding a vulnerability or a vendor announcing a retirement. You only hear about what's new: in the app, in Slack, in Google Chat, or through a signed webhook.

| | |
|---|---|
| App | http://localhost:8090 (landing · scan report · `/monitor`) |
| Launch film | Shared separately (104 s, 1080p, original score and voiceover); not part of the repo |
| API docs | http://localhost:8090/api/docs |
| Deeper docs | [Architecture](docs/ARCHITECTURE.md) · [Design](docs/DESIGN.md) · [Experiments](docs/EXPERIMENTS.md) · [Positioning](docs/POSITIONING.md) |

Built for the Olostep hackathon. Every vendor page, changelog and advisory reference Driftwatch reads comes through Olostep.

---

## Why this matters

| Evidence | Number | Source |
|---|---:|---|
| Breaches that start with an exploited vulnerability | 31% | Verizon DBIR 2026 |
| Exploited bugs attacked on or before the day they were published (2025) | 29% | VulnCheck |
| Average cost of a breach in the US | $10.22M | IBM 2025 |
| Equifax: one unpatched Apache Struts flaw | 147M people, up to $425M settlement | US FTC |
| GitHub issues in 2026: Anthropic `not_found_error` / `max_tokens` rejected | 739 / 813 (2025: 75 / 367) | GitHub search |

**Measured on real repos:**
- **Recall:** found the bug in 16 of 21 in-scope repos that had an open issue about it.
- **False alarms:** raised 1 production finding across 8 healthy popular LLM repos, and it was a real one.
- **Vulnerability noise:** ranked 87% of vulnerable packages low because the code never imports them.
- **Evidence:** 20 of 20 parameter rules are quote-verified against the vendor's page.

Method and misses: [docs/EXPERIMENTS.md](docs/EXPERIMENTS.md).

---

## Architecture

```mermaid
flowchart LR
  subgraph World["Outside world"]
    V["Vendor notices<br/>OpenAI · Anthropic · Google · AWS · GitHub · Mistral · Cohere · Groq"]
    K["Threat intel<br/>CISA KEV · OSV.dev · FIRST EPSS"]
    G["GitHub<br/>codeload snapshot · raw files"]
  end
  O(["Olostep<br/>/scrapes · /batches · /retrieve · /searches · /answers"])

  subgraph Edge["Edge"]
    CA["Caddy :8090<br/>/api → api · / → web · SSE unbuffered"]
  end
  subgraph App["Application"]
    WEB["web · Next.js 16<br/>landing · live scan · report · monitor"]
    API["api · FastAPI ×4<br/>scans · signals · watches · Mender chat (SSE)"]
  end
  subgraph Workers["Celery workers (the Watch)"]
    WS["worker-scan · queue scan<br/>Scout → Warden → Tracer → Marshal"]
    WB["worker-bulk · queue scan_bulk<br/>monitoring + report scans"]
    WW["worker-web · queues web, notify<br/>Herald fetch · signals · alerts"]
    WL["worker-llm · queue llm<br/>Herald extraction · Tracer advisory reading"]
    BT["beat<br/>hourly signals · daily refresh · housekeeping"]
  end
  subgraph State["State"]
    PG[("Postgres 16<br/>rules · retirements · scans · findings · advisories · watches")]
    RD[("Redis 7<br/>broker · pub/sub · signals · alert history · caches · credit cap")]
  end
  LLM(["LLM chain<br/>Gemini (OpenAI-compatible) → OpenRouter fallbacks"])
  OUT["Alerts<br/>in-app · Slack · Google Chat · HMAC webhook · badge"]

  User((Engineer / security)) --> CA --> WEB & API
  API -->|enqueue| RD
  RD --> WS & WB & WW & WL
  BT --> RD
  V --> O --> WW
  O --> WL
  O --> API
  K --> WS & WW
  G --> WS
  WS & WB & WW & WL --> PG
  WS -->|events| RD -->|SSE| API
  WL & WS & API --> LLM
  WW --> OUT
```

### A scan, end to end

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as api
  participant Q as Redis
  participant W as worker-scan
  participant GH as GitHub
  participant DB as Postgres
  participant OSV as OSV / KEV / EPSS
  participant L as LLM chain
  U->>A: POST /api/scans {repo}
  A->>DB: create scan (reuse one < 10 min old)
  A->>Q: scan.run (queue scan)
  U->>A: GET /api/scans/{id}/events (SSE)
  W->>GH: Scout: stream tarball at one commit (size caps, 240 s deadline)
  W->>W: Scout: inventory LLM calls, models, runtimes, CI actions, lockfiles
  W->>DB: Warden: load verified retirements + parameter rules
  W->>W: Warden: match retired / rejected / ignored / EOL at exact lines
  W->>OSV: Tracer: OSV /querybatch, CISA KEV, EPSS
  W->>L: Tracer: read top advisories → vulnerable function (cached per advisory)
  W->>W: Tracer: reachability (imports, call sites)
  W->>DB: Marshal: rank, grade, headline, findings
  W-->>Q: every step publishes an event
  Q-->>A: pub/sub
  A-->>U: live agent stations, then the report
```

### Monitoring, the loop that makes it continuous

```mermaid
sequenceDiagram
  participant B as beat (hourly :17)
  participant M as Marshal (monitor.check_signals)
  participant K as CISA KEV
  participant H as Herald's change log
  participant S as scan_bulk
  participant N as notify
  B->>M: run
  M->>K: fetch catalog, diff against seen CVE ids
  M->>H: new rows in deprecation_changes
  alt anything new
    M->>M: record signals (Redis, shown in the live feed and /api/signals)
    M->>S: re-scan every monitored repo now
    S->>N: after_watch_scan
    N->>N: diff finding fingerprints vs previous scan
    N-->>N: deliver only new findings (app · Slack · Google Chat · webhook)
  end
```

### Mender's tool loop

```mermaid
flowchart TD
  Q[User question + finding context] --> P[System prompt: verify in code, quote vendor, teach in order]
  P --> C{LLM chain call<br/>tools offered while round < 8}
  C -- tool calls --> T[Run tools<br/>repo · findings · retirements · packages · Olostep web]
  T -->|results, step events streamed| C
  C -- model error --> F[Next model in chain]
  F --> C
  C -- final text --> A[Stream answer + cited sources]
  T -. per-turn cap: 60 Olostep credits .- T
```

---

## The Watch: six agents

| Agent | Job | Uses | How it resolves |
|---|---|---|---|
| **Herald** | Keeps the knowledge true | Olostep `/batches`, `/retrieve` and `/scrapes` for 20 vendor sources; the LLM for structured extraction | Turns each vendor page into rows: a retirement (id, platform, shutdown date, behaviour, replacement) or a parameter rule (model regex, parameter, effect). A row is kept only if its **verbatim quote is found on the page** (fuzzy and whitespace-insensitive match). A verified row is never overwritten by an unverified reading. Changes are logged as signals. |
| **Scout** | Maps the stack | GitHub codeload, safe tar streaming, path classifier | Classifies every file (production, test, example, docs, catalog). Finds LLM calls in Python and TypeScript (OpenAI, Anthropic, Gemini, LangChain, Vercel AI SDK, and raw HTTP payloads sent to `/chat/completions`). Parses lockfiles for npm, PyPI, Go, crates.io, RubyGems and Packagist. |
| **Warden** | What will break | Herald's verified rules, `scanner/breaks.py`, `scanner/contracts.py` | Matches quoted model IDs with per-platform dates. Counts only hard-coded production lines. Model catalogs (8+ IDs in one file) and tests are ranked low. For each call it reads the model and the parameters it sends: a reasoning model sent `max_tokens` is **rejected**, Gemini 3.6+ sent `temperature` is **ignored**, and a model that comes from config is "**breaks on model switch**". |
| **Tracer** | What can be exploited | OSV.dev, CISA KEV, EPSS, Olostep `/scrapes` for thin advisories, the LLM | Reads each top advisory (and, if the text is thin, its reference page) to name the vulnerable function. Then checks whether your code imports the package and calls that function, citing `file:line`. The analysis is cached per advisory and reused by every repo. |
| **Marshal** | Ranks and alerts | Celery beat, Redis | Grades the repo and writes the headline. Ranks exploited and rejected findings first. Hourly signals trigger re-scans, and only new fingerprints are alerted. |
| **Mender** | Explains and fixes | A tool-calling chat agent (12 tools) and the Fixer | See below. |

### Mender, the chat agent

Mender is a tool-calling loop over the LLM chain: at most **8 rounds**, and at most **60 Olostep credits per turn**. Each tool call streams to the UI as it runs.

| Tool | What it does | Backed by |
|---|---|---|
| `search_repo` · `read_repo_file` · `list_repo_files` | Reads the scanned repo **at the scanned commit**, with lines and GitHub links | Repo snapshot cache (6 h) |
| `get_scan` · `get_finding` | Reads the report and finding evidence | Postgres |
| `suggest_fix` | Writes a patch whose "before" lines must match the file exactly, so it applies cleanly | Fixer + raw GitHub file |
| `find_retirements` | Checks that a replacement isn't retiring too, following replacement chains | Herald's dataset |
| `check_package` | Looks up a package version's vulnerabilities, KEV status and EPSS | OSV, KEV, EPSS |
| `scan_repo` | Scans another repo | Scan pipeline |
| `web_search` | Searches the live web | Olostep `/searches` |
| `read_page` | Reads any URL as markdown | Olostep `/scrapes` |
| `ask_web` | Gives a cited synthesis across sources | Olostep `/answers` |

The system prompt makes Mender verify claims in the code before making them, quote the vendor, and teach in a fixed order: what it is → why it matters → evidence → fix → how to verify.

### What runs the agents

- **Celery 5 on Redis.** Five queues: `scan` (interactive), `scan_bulk` (monitoring and reports, so a person is never stuck behind them), `web` (Olostep and alerts), `llm` (rate-limited model calls) and `notify`.
- **Reliability:** `acks_late`, `reject_on_worker_lost`, prefetch 1, time limits, a failed-task table, and Celery Beat for schedules.
- **LLM client.** One OpenAI-compatible client over a **chain** of models: Gemini flash and flash-lite variants first, then OpenRouter free models.
  - Per-model requests-per-minute and tokens-per-minute limits.
  - Cooldowns: 30 min after a daily-quota 429, 60 min after a 404.
  - Structured output validated with Pydantic, falling back down the chain on failure.
  - Two tiers: `smart` (Mender, Herald, Fixer) and `fast` (Tracer's advisory readings).
- **Live UI.** Every agent step is written to Postgres and published on Redis pub/sub. The API streams it over SSE, and the scan page replays it when you load it later.

---

## How Olostep is used

| Endpoint | Called by | When | Why |
|---|---|---|---|
| `POST /v1/batches` | Herald (`knowledge.refresh_batch`) | Daily, 03:00 (Beat) | One batch fetches every vendor source page |
| `GET /v1/batches/{id}`, `GET /v1/batches/{id}/items` | Herald (`knowledge.poll_batch`) | About 90 s after the batch, polled until done (or a webhook fires) | Collect results |
| `GET /v1/retrieve` | Herald | For each batch item | Get the markdown. A content hash skips unchanged pages, so the LLM only reads pages that changed |
| `POST /v1/scrapes` (markdown) | Herald (on demand), Tracer, Mender `read_page` | Forced refresh; advisory text too thin; the user or agent opens a URL | JS-heavy vendor pages, advisory reference pages, any page |
| `POST /v1/searches` | Mender `web_search` | During chat | Live web search for changelogs, issues and release notes |
| `POST /v1/answers` | Mender `ask_web` | During chat | Cited synthesis when search plus read would take many steps |
| Webhook → `POST /api/internal/olostep-webhook` | Olostep | When a batch completes (if a public URL is set) | Process batches without polling |

**Guardrails:**
- Every call reserves credits against a **hard budget in Redis** (`OLOSTEP_CREDIT_BUDGET`) and is written to the `api_usage` ledger.
- Retries use backoff.
- Mender has a per-turn credit cap.

**Real usage so far:** about 290 credits built and maintained the knowledge base (20 sources, 566 verified retirements, 20 parameter rules) and served 202 scans across 71 repos. In detail: 128 scrapes, 1 batch, 20 retrieves and 8 searches.

---

## How we optimised

| Problem | What we did |
|---|---|
| Re-reading unchanged vendor pages costs credits and LLM calls | One Olostep batch per day, plus a **content-hash diff**. Only changed pages reach Herald's LLM |
| Advisory analysis is expensive | Tracer's reading is **cached per advisory in Postgres** and reused by every repo (2,415 advisories cached) |
| Vulnerability noise | **Reachability** (import and call-site check) pushes 87% of vulnerable packages down |
| False "breaks" from catalogs, tests and docs | Precision rules: quoted literals only, a **catalog detector** (8+ IDs in a file), test and example scoping, per-platform dates |
| False parameter findings | Payload-scoped raw-HTTP detection. Anthropic payloads excluded. Files that already use `max_completion_tokens` skipped. Config-driven calls flagged only when the file imports the OpenAI SDK |
| Bulk scans delaying people | Separate `scan_bulk` queue and worker |
| Free LLM quotas | Model chain with per-model limits and long cooldowns. Failed analyses are not cached |
| Huge repos | Streaming tar with size and file caps and a 240 s download deadline |
| Repeated scans | A scan of the same repo within 10 minutes is reused. Repo snapshots for Mender are cached for 6 h. KEV is cached 12 h, EPSS 24 h |
| Live progress without polling | Redis pub/sub to SSE, with events persisted for replay |

---

## API (selected)

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/scans` `{repo, fresh?}` | Start a scan |
| `GET` | `/api/scans/{id}` · `/api/scans/{id}/events` (SSE) | Report · live events |
| `POST` | `/api/findings/{id}/fix` | Mender's Fixer: a verified patch |
| `POST` | `/api/chat` (SSE) | Mender chat |
| `GET` | `/api/signals` | Newly exploited CVEs and upcoming shutdowns |
| `POST` · `GET` · `DELETE` | `/api/watches` | Monitoring (`app` · `slack` · `gchat` · `webhook`) |
| `GET` | `/api/retirements` · `/api/retirements/changes` · `/api/retirements/feed.xml` | Dataset, change log, RSS |
| `GET` | `/api/badge/{owner}/{repo}.svg` | README badge |
| `POST` | `/api/v1/scans` · `/api/v1/watches` · `/api/v1/chat` | Keyed API (`dfs_…` keys, hashed) |

---

## Run it locally

**Requirements:** Docker with Compose v2, about 4 GB of free RAM, and ports 8090, 8002, 5556, 5434 and 6381 free.

### 1. Configure the environment

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | Required | What it is |
|---|---|---|
| `OLOSTEP_API_KEY` | yes | Olostep key: every vendor page and web read goes through it |
| `GEMINI_API_KEY` | yes | Google AI Studio key (the free tier works; it allows about 500 requests per model per day) |
| `INTERNAL_SECRET` | yes | Protects `/api/internal/*`. Generate it with `openssl rand -hex 32` |
| `API_KEY_PEPPER` | yes | Mixed into stored API-key hashes. Generate it with `openssl rand -hex 32` |
| `OPENROUTER_API_KEY` | optional | Fallback models when the Gemini quota runs out |
| `GITHUB_TOKEN` | optional | Raises GitHub rate limits for repo downloads |
| `OLOSTEP_CREDIT_BUDGET` | optional | Hard cap on Olostep credits (default 600) |
| `APP_URL` | optional | Public base URL used in alert links (default `http://localhost:8090`) |
| `PUBLIC_URL` | optional | Internet-reachable URL, only needed for Olostep batch webhooks |
| `HTTP_PORT` | optional | Port for the app (default 8090) |

### 2. Start the stack

```bash
docker compose up -d --build
docker compose ps            # wait until api, postgres and redis show "healthy" (the first build takes a few minutes)
```

### 3. Build the knowledge base (one Olostep batch, about 20 credits)

```bash
set -a; source .env; set +a
curl -X POST "http://localhost:8090/api/internal/refresh?force=true" -H "X-Internal-Secret: $INTERNAL_SECRET"
```

After that, Celery Beat keeps the knowledge base fresh on its own: a daily refresh at 03:00 and hourly signals.

### Where everything runs

| Service | URL | Notes |
|---|---|---|
| App (landing, scans, monitor) | http://localhost:8090 | Caddy: `/api/*` goes to the API, everything else to the web app |
| Monitor page | http://localhost:8090/monitor | |
| API docs (OpenAPI) | http://localhost:8090/api/docs | |
| Health | http://localhost:8090/api/health | |
| API (direct) | http://127.0.0.1:8002 | FastAPI, bypassing Caddy |
| Flower (Celery task monitor) | http://127.0.0.1:5556 | |
| Postgres | `127.0.0.1:5434` | user / db `defuse` |
| Redis | `127.0.0.1:6381` | |

Backing services bind to `127.0.0.1` only. Only the app port (8090) is exposed on your network.

### Useful commands

```bash
docker compose logs -f api worker-scan          # follow logs
docker compose up -d --build web                # rebuild after frontend changes
docker compose down                             # stop (data is kept in volumes)
docker compose run --rm --no-deps -v $PWD/backend/tests:/app/tests api sh -c "pip install pytest && pytest -q tests"   # 45 tests
```

## Project layout

```
backend/app/
  olostep/client.py     Olostep: scrapes, batches, retrieve, searches, answers; credit cap + ledger
  llm/client.py         model chain, rate limits, cooldowns, structured output, tool calls
  agents/               librarian (Herald), analyst (Tracer's reader), copilot (Mender), fixer
  scanner/              repo, inventory, paths (Scout) · breaks, contracts (Warden) · vulns, reach (Tracer)
  tasks/                scan pipeline · knowledge (Herald) · monitor (signals) · notify (alerts) · report
  routers/              scans (+SSE, badge) · dataset (+signals) · chat · developer (watches, v1) · system
frontend/               Next.js 16: landing, live scan + report, monitor
docs/                   architecture, design, experiments, positioning, strategy
docker-compose.yml      the whole stack
```

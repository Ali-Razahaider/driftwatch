# Defuse — architecture

> Paste a GitHub repo. Defuse finds the time bombs in it: retired AI models, runtimes and CI actions
> hard-coded in your code (with the vendor's own notice and date), plus the few dependency
> vulnerabilities that actually matter (exploited in the wild, or called by your code).
> Then it keeps watching, and you can ask its agent anything about your stack and the live web.

## Topology

```
                 browser                        API clients / CI / webhooks
                    │                                     │
              ┌─────▼─────────────────────────────────────▼─────┐
              │ Caddy :8090   /api/* → api      /* → web         │  (SSE unbuffered)
              └─────┬───────────────────────────────┬────────────┘
                    │                               │
        ┌───────────▼───────────┐       ┌───────────▼───────────┐
        │ web  (Next.js 16)     │       │ api  (FastAPI, 4 workers)
        │ landing, live scan,   │       │ scans · reports · dataset
        │ report, dataset,      │       │ copilot chat (SSE)    │
        │ copilot chat, docs    │       │ API keys · watches    │
        └───────────────────────┘       │ badges · OG cards     │
                                        └───────────┬───────────┘
                                 enqueue │          │ read/write
                    ┌────────────────────▼──┐   ┌───▼──────────┐
                    │ Redis 7               │   │ Postgres 16  │
                    │ broker · rate limits  │   │ dataset,     │
                    │ locks · pub/sub (SSE) │   │ scans,       │
                    │ caches · credit cap   │   │ findings,    │
                    └──┬──────────┬─────────┘   │ chats, keys  │
                       │          │             └──────────────┘
      ┌────────────────▼─┐  ┌─────▼────────────┐  ┌──────────────────┐
      │ worker-scan      │  │ worker-web       │  │ worker-llm       │
      │ queue: scan      │  │ queue: web,notify│  │ queue: llm       │
      │ Fetcher→Inventory│  │ Olostep scrapes, │  │ Librarian agent  │
      │ →Breaks→Advisory │  │ batches, retrieve│  │ (vendor page →   │
      │ →Analyst→Reach→  │  │ webhook delivery │  │  verified rows)  │
      │ Verdict          │  └──────────────────┘  └──────────────────┘
      │ /workspace vol   │        beat: daily refresh · watches · housekeeping
      └──────────────────┘        flower: task monitor (127.0.0.1:5556)
```

## The agents

| Agent | What it does | Tools / data |
|---|---|---|
| **Librarian** | Reads vendor retirement pages and turns them into dataset rows (identifier, platform, shutdown date, behaviour, replacement), each with a verbatim quote verified against the page | Olostep Scrapes + Batches, LLM structured output, fuzzy quote check |
| **Fetcher** | Streams a public repo snapshot safely (size caps, no symlinks/traversal, nothing executed) | GitHub codeload |
| **Inventory** | Parses lockfiles: npm, PyPI, Go, crates.io, RubyGems, Packagist | pure parsers |
| **Breaks** | Matches retiring identifiers in code/config with precision rules (quoted literals only, comments/docs ignored, tests separated, hard-coded vs mentioned, per-platform dates) | dataset |
| **Advisories** | Finds vulnerable package versions and enriches them | OSV.dev, CISA KEV, FIRST EPSS |
| **Analyst** | Reads an advisory (and, if thin, its reference page via Olostep) to name the vulnerable functions and the exposure condition; cached per advisory | Olostep Scrapes, LLM |
| **Reach** | Does *your* code import the package / call the vulnerable function? Every verdict cites file:line | code index |
| **Verdict** | States (exploded · rerouted · unsupported · ticking / exploited · reachable · imported · not reachable), grade, headline | — |
| **Fixer** | Reads affected files at the scanned commit (raw.githubusercontent), proposes line edits, keeps only edits whose "before" matches the file, builds a unified diff. Follows replacement chains through the dataset so it never suggests a retired model | LLM, dataset |
| **Copilot** | Chat agent with tools: search the web, ask the web (cited), read any page, look up retirements, check a package, scan a repo, read a scan | Olostep Searches, Answers, Scrapes; dataset; OSV/KEV/EPSS; scan pipeline |

## Flows

**Dataset upkeep (daily, Beat → worker-web → worker-llm)**
1. One Olostep **Batch** fetches every vendor source page (OpenAI, Anthropic, Gemini API, Vertex AI, Mistral, Cohere, Groq, Bedrock, Lambda, GitHub Actions …).
2. Content hash diff → only changed pages go to the Librarian.
3. Rows upserted; a verified row is never overwritten by an unverified reading.

**Scan (worker-scan, one task per scan, ~5–90 s)**
Fetcher → Inventory → Breaks → Contracts (verified vendor rules per LLM call) → Advisories (OSV batch, KEV, EPSS) → Analyst (top N, cached) → Reach → Verdict.
Every step publishes events to `scan:{id}` (Redis pub/sub) and persists them (replayable SSE).

**Watch (daily)** re-scans watched repos, diffs finding fingerprints against the previous scan, and delivers only what's new (signed webhook, Google Chat, Slack).

**State of the stack (weekly, Beat)** scans a curated list of ~40 popular repos (trigger `report`, lighter Analyst budget) and aggregates hard-coded production findings only.

**Change log** the Librarian records `added` / `date_changed` / `status_changed` events when a vendor page changes (not on first import) → `/api/retirements/changes`, RSS.

**Copilot chat (api, streaming)** tool loop on the LLM chain; each tool call is streamed to the UI as it happens; answers cite sources.

## Developer platform
- `POST /api/v1/scans` `{repo}` → `{id, status_url}` · `GET /api/v1/scans/{id}` → summary + findings
- `GET /api/v1/retirements?q=&platform=&before=` → the dataset
- `POST /api/v1/watches` `{repo, channel, url}` → daily diff notifications (HMAC-signed webhooks)
- `POST /api/v1/chat` → copilot (SSE)
- API keys: `dfs_…`, stored hashed (SHA-256 + pepper), per-key rate limits.
- Badge: `/api/badge/{owner}/{repo}.svg` · Share card: `/scan/{id}/opengraph-image`

## Reliability
- Celery: `acks_late`, `reject_on_worker_lost`, prefetch 1, time limits, dead-letter table.
- Olostep: hard credit cap in Redis, retries with backoff, full usage ledger.
- LLM: multi-provider chain (Gemini → OpenRouter free models), per-model RPM/TPM limits, cooldown on 429.
- Caching: OSV advisories + Analyst readings in Postgres (read once, reused by every repo); KEV 12 h, EPSS 24 h in Redis.
- Safety: repos are only read, never executed; size and file-count caps; per-IP scan limits.

## Data model
`sources` → `deprecations` (the dataset) · `advisories` (OSV cache + analysis) · `repos` → `scans` → `findings`, `scan_events` · `watches` · `api_keys` · `conversations` → `messages` · `api_usage` (ledger) · `failed_tasks`

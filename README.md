# Defuse

**Find the time bombs in your code.**

AI models, runtimes and CI actions get retired every month, and code that calls them breaks without warning. Defuse scans a GitHub repo and shows:

- **What will break.** Retired or retiring AI models (OpenAI, Anthropic, Gemini API, Vertex AI, Mistral, Cohere, Groq, Bedrock), AWS Lambda runtimes and GitHub Actions, at the exact file and line, with a verified quote from the vendor's own notice and the shutdown date.
- **What can get you hacked.** Only the dependency vulnerabilities that matter: exploited in the wild (CISA KEV), or imported and called by your code.

Then it keeps watching. You can also ask **Copilot**, an agent that searches the live web, reads changelogs and checks packages, with sources.

Built for the Olostep hackathon. Olostep is the web layer: every vendor page, changelog and advisory Defuse reads comes through Olostep.

---

## Why this matters

We validated the problem before building:

| Evidence | Number |
|---|---|
| GitHub issues in 2026 with Anthropic's "model not found" error | 739 (about half are retirements, e.g. `claude-sonnet-4-5` retired 30 Nov 2026) |
| GitHub issues in 2026 with OpenAI's "model has been deprecated" error | 556 |
| Popular repos (of 99 scanned) that hard-code an API already shut down or retiring within a year | about 1 in 4 |
| Vulnerable packages in 10 popular repos that the repo's own code never imports | 87% (683 → 91 imported) |
| Vulnerable packages on CISA's exploited list found in those repos | 2 (e.g. `litellm 1.83.7` in mem0) |

Real findings from public repos:

- `google-gemini/gemini-cli` defaults its browser agent to `gemini-2.5-computer-use-preview-10-2025`, which Google lists as shut down on 28 Jul 2026.
- `browser-use/browser-use` runs its Claude workflow on `claude-opus-4-20250514` (shut down 15 Jun 2026) with fallback `claude-3-5-sonnet-20241022` (shut down 28 Oct 2025).
- `mem0ai/mem0` pins `litellm 1.83.7`, which has two vulnerabilities CISA lists as actively exploited.

Date trackers for model retirements exist; scanners that look at your code barely do. Defuse connects the two, and adds the security signal that actually matters.

## Features

| | |
|---|---|
| **Scan** | Paste `owner/repo`. Seven agents work in sequence (live progress over SSE); most scans finish in 5–90 s. |
| **Report** | Grade (A–F), verdict, countdown to the next shutdown, findings with code links at the exact commit, vendor quotes, fixes. Tests/examples and "mentioned only" lines are separated so the urgent items lead. |
| **Retirements** | A public, searchable dataset of ~520 retirements across 10 platforms, each with a verified vendor quote. Re-read daily. |
| **Copilot** | Chat agent with tools: web search, cited web answers, read any page, dataset lookup, package check, scan a repo, read a scan. Streams each tool step. |
| **Watches** | Daily re-scan; Slack, Google Chat or signed webhook only when something new appears. |
| **API** | API keys, `/api/v1/scans`, `/api/v1/retirements`, `/api/v1/watches`, `/api/v1/chat`. OpenAPI at `/api/docs`. |
| **Sharing** | Per-scan social card, README badge, stable `/repo/owner/name` URL. |

### v2

| | |
|---|---|
| **Suggest a fix** | The Fixer agent reads the affected files at the scanned commit and writes a minimal patch. Every edit is checked against the real file before it's accepted, so the `.patch` always applies. It follows the vendor's replacement chain, so it never suggests a model that has itself been retired (e.g. Groq's `llama3-70b-8192` → `llama-3.3-70b-versatile` is retired too → `openai/gpt-oss-120b`). |
| **State of the stack** | `/report`: Defuse scans ~40 popular AI and serverless repos weekly and publishes what it finds: share of repos calling a shut-down API, most common retired IDs, worst offenders, all linked to evidence. |
| **Catalog-aware counting** | Files listing 8+ retired models (model catalogs, registries) are marked as catalogs; headline numbers only count lines that set or pass a retired ID. |
| **Changes feed** | The Librarian records new retirements and moved dates; shown on `/retirements` and published as RSS (`/api/retirements/feed.xml`). |
| **New since last scan** | Findings are fingerprinted; a re-scan shows what's new and what was resolved. |
| **Watching** | `/watching` lists your watched repos with latest grade and delivery status. |
| **Ask Copilot about a finding** | One click opens Copilot with the migration question pre-filled. |
| **Status** | `/status`: components, workers, queues, scan latency, Olostep usage, and freshness of every vendor source. |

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
  worker-scan  queue scan   Fetcher → Inventory → Breaks → Advisories → Analyst → Reach → Verdict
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
frontend/               Next.js app: landing, scan report, retirements, report, copilot, watching, status, API docs
docker-compose.yml      the whole stack
```

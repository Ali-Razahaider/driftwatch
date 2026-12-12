# Driftwatch: architecture

> Continuous monitoring for engineering and security teams. A team of six agents ("the Watch") watches the vendors, models, runtimes and packages a team's repos depend on, and reports which change will cause an outage (**will break**) or a breach (**can be exploited**), at the exact line, with the vendor's own words and the fix.

![Architecture](architecture.png)

## The Watch

Eleven implementation steps folded into six agents, each with one job:

| Agent | Job | Code | Runs on |
|---|---|---|---|
| **Herald** | Reads vendor retirement pages, migration guides and changelogs through Olostep. Extracts retirements (identifier, platform, shutdown date, behaviour, replacement) and parameter rules (model regex, parameter, effect). Keeps a row only while its verbatim quote is still on the page. Records changes (`added`, `date_changed`, `status_changed`). | `agents/librarian.py`, `tasks/knowledge.py` | worker-web (fetch), worker-llm (extract) |
| **Scout** | Streams the repo at one commit (size caps, no symlinks, nothing executed) and maps every LLM call, model ID, runtime, CI action and lockfile package. | `scanner/repo.py`, `scanner/inventory.py`, `scanner/paths.py` | worker-scan |
| **Warden** | What will break. Models retired or rerouted, runtimes and CI actions past end of life (`scanner/breaks.py`). Parameters a model rejects or silently ignores, per call, including raw HTTP payloads (`scanner/contracts.py`). | `scanner/breaks.py`, `scanner/contracts.py` | worker-scan |
| **Tracer** | What can be exploited. OSV advisories for each package version, CISA KEV and EPSS, an LLM reading of each advisory to name the vulnerable function (cached per advisory), then reachability: does your code import the package and call that function? | `scanner/vulns.py`, `agents/analyst.py`, `scanner/reach.py` | worker-scan, worker-llm |
| **Marshal** | Ranks findings, grades the repo, writes the headline. Hourly, checks for **signals** (new KEV entries, new vendor changes) and re-scans every monitored repo. Diffs findings by fingerprint and alerts only on what's new. | `tasks/scan.py` (verdict), `tasks/monitor.py`, `tasks/notify.py` | worker-scan, worker-web, beat |
| **Mender** | Chat agent with your repo open at the scanned commit. Its tools are search, read and list repo files, read findings, check a package, look up retirements, and search, ask or read the web through Olostep. Writes patches whose "before" must match the file, and follows replacement chains so it never suggests a model that is also retiring. | `agents/copilot.py`, `agents/fixer.py`, `scanner/repo_cache.py` | api (SSE) |

## Flows

**Scan (one Celery task, 30–90 s)**
Scout → Warden → Tracer → Marshal. Every step emits events to Redis pub/sub (`scan:{id}`) and Postgres, so the live view is replayable over SSE. Interactive scans use the `scan` queue; monitoring and report scans use `scan_bulk`, so they never delay a person waiting.

**Monitoring (the loop that makes it continuous)**
1. A user turns on monitoring for a repo: in-app, Slack, Google Chat, or a signed webhook.
2. **Hourly**, Marshal's `monitor.check_signals` pulls the CISA KEV catalog and Herald's new vendor changes. Anything new becomes a signal: it's shown in the live feed on the site and in `/api/signals`.
3. On any new signal, every monitored repo is re-scanned right away. On top of that there is a daily re-scan.
4. `notify.after_watch_scan` diffs finding fingerprints against the previous scan and delivers only new ones. Every alert is also kept for the Monitor page.

**Knowledge upkeep (daily)**
One Olostep batch fetches every source page. Content hashes skip unchanged pages. Herald extracts from changed pages only, and a verified row is never overwritten by an unverified reading.

**Mender chat**
A tool loop on the LLM chain (Gemini with fallbacks), at most 8 rounds. Each tool call streams to the UI as it happens, and answers cite sources.

## Topology (Docker Compose)

| Service | Role |
|---|---|
| caddy `:8090` | `/api/*` → api, everything else → web, SSE unbuffered |
| web | Next.js 16: landing, live scan, report, monitor |
| api | FastAPI (4 workers): scans, signals, watches, Mender chat, badges |
| worker-scan / worker-bulk | the scan pipeline (interactive / monitoring + reports) |
| worker-web | Olostep fetches, alert delivery, signals |
| worker-llm | Herald extraction, Tracer's advisory reading |
| beat | hourly signals, daily refresh and re-scans, housekeeping |
| postgres 16, redis 7 | state; queues, pub/sub, caches, rate limits, Olostep credit cap |
| flower | task monitor on 127.0.0.1:5556 |

```mermaid
flowchart LR
  V[Vendor notices] -->|Olostep| H(Herald)
  K[CISA KEV · OSV · EPSS] --> T(Tracer)
  G[GitHub repo] --> S(Scout)
  H -->|verified rules| W(Warden)
  S --> W --> T --> M(Marshal)
  M -->|findings| DB[(Postgres)]
  M -->|events| R[(Redis)]
  R -->|SSE| UI[Web UI]
  K -->|hourly signals| M
  H -->|vendor changes| M
  M -->|new findings only| A[Slack · Google Chat · webhook · in-app]
  UI <-->|chat| Me(Mender)
```

## Reliability

- **Celery:** `acks_late`, `reject_on_worker_lost`, prefetch 1, time limits, failed-task table.
- **Olostep:** hard credit cap in Redis, retries with backoff, usage ledger.
- **LLM:** model fallback chain with per-model cooldowns. Analyses aren't cached when the model failed.
- **Downloads:** a 240-second deadline, so very large repos fail fast with a clear message.
- **Safety:** repos are read, never executed; size and file-count caps; per-IP scan and watch limits; webhooks signed with HMAC-SHA256.

## Data model

- `sources` → `deprecations`, `contract_rules` (Herald's knowledge)
- `deprecation_changes` (signals)
- `advisories` (OSV cache + analysis)
- `repos` → `scans` → `findings`, `scan_events`
- `watches` (monitoring; alert history in Redis)
- `conversations` → `messages`
- `api_usage`, `failed_tasks`

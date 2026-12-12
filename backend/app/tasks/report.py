"""'State of the stack': scan a curated set of popular repos and aggregate what we find."""

import logging
from collections import Counter

from sqlalchemy import select

from app.celery_app import celery
from app.db import session_scope
from app.models import Finding, Repo, Scan

log = logging.getLogger(__name__)

REPORT_REPOS = [
    # AI apps, agents and frameworks
    "browser-use/browser-use", "google-gemini/gemini-cli", "mem0ai/mem0", "Mintplex-Labs/anything-llm", "chatboxai/chatbox",
    "binary-husky/gpt_academic", "zhayujie/CowAgent", "HKUDS/LightRAG", "OpenMontageInc/OpenMontage", "AstrBotDevs/AstrBot",
    "QuantumNous/new-api", "router-for-me/CLIProxyAPI", "microsoft/markitdown", "ollama/ollama", "VectifyAI/PageIndex",
    "ItzCrazyKns/Vane", "TauricResearch/TradingAgents", "headroomlabs-ai/headroom", "vercel/ai", "crewAIInc/crewAI",
    "microsoft/autogen", "danny-avila/LibreChat", "FlowiseAI/Flowise", "continuedev/continue", "Significant-Gravitas/AutoGPT",
    "run-llama/llama_index", "langchain-ai/langchainjs", "open-webui/open-webui", "khoj-ai/khoj", "2FastLabs/agent-squad",
    # serverless
    "Miserlou/Zappa", "serverless/examples", "aws/chalice", "dherault/serverless-offline", "alexcasalboni/aws-lambda-power-tuning",
    "keithrozario/Klayers", "middyjs/middy", "aws-powertools/powertools-lambda-python", "architect/architect",
    "LeanerCloud/AutoSpotting", "firebase/functions-samples",
]


@celery.task(name="report.run_all")
def run_all() -> dict:
    from app.tasks.scan import create_scan

    for name in REPORT_REPOS:
        create_scan(name, trigger="report", reuse_minutes=0)
    return {"queued": len(REPORT_REPOS)}


def aggregate() -> dict:
    keys = [n.lower() for n in REPORT_REPOS]
    with session_scope() as db:
        repos = db.scalars(select(Repo).where(Repo.full_name.in_(keys), Repo.latest_scan_id.isnot(None))).all()
        rows, ident_counter, vendor_counter = [], Counter(), Counter()
        exploded_repos = ticking_repos = exploited_repos = rerouted_repos = contract_repos = 0
        contract_counter = Counter()
        total_vuln, total_skip = 0, 0
        for repo in repos:
            s = db.get(Scan, repo.latest_scan_id)
            if not s or s.status != "done":
                continue
            sm = s.summary or {}
            prod = db.scalars(select(Finding).where(Finding.scan_id == s.id, Finding.category == "break")).all()
            prod = [f for f in prod if (f.details or {}).get("scope") == "prod" and (f.details or {}).get("hardcoded")]
            contracts = [f for f in prod if (f.details or {}).get("kind") == "contract" and f.state in ("rejected", "ignored", "shape")]
            contract_repos += 1 if contracts else 0
            for f in contracts:
                contract_counter[(f.title, f.state)] += 1
            for f in prod:
                if f.state in ("exploded", "rerouted"):
                    ident_counter[(f.identifier, (f.details or {}).get("platform_label", f.vendor))] += 1
                    vendor_counter[(f.details or {}).get("platform_label", f.vendor)] += 1
            exploded_repos += 1 if sm.get("exploded") else 0
            rerouted_repos += 1 if sm.get("rerouted") else 0
            ticking_repos += 1 if sm.get("ticking") else 0
            exploited_repos += 1 if sm.get("exploited") else 0
            total_vuln += sm.get("vulnerable_packages", 0)
            total_skip += sm.get("not_reachable", 0)
            worst = next((f for f in sorted(prod, key=lambda f: -f.rank) if f.state in ("exploded", "rerouted")), None)
            rows.append({"repo": repo.display_name or repo.full_name, "stars": repo.stars, "scan_id": s.public_id,
                         "grade": sm.get("grade"), "headline": sm.get("headline"), "exploded": sm.get("exploded", 0),
                         "rerouted": sm.get("rerouted", 0), "ticking": sm.get("ticking", 0), "exploited": sm.get("exploited", 0),
                         "worst": {"identifier": worst.identifier, "vendor": (worst.details or {}).get("platform_label"),
                                   "where": f"{worst.locations[0]['path']}:{worst.locations[0]['line']}" if worst.locations else ""}
                         if worst else None, "finished_at": s.finished_at.isoformat() if s.finished_at else None})
    n = len(rows)
    rows.sort(key=lambda r: (-(r["exploded"] + r["rerouted"]), -r["exploited"], -r["stars"]))
    return {
        "repos_scanned": n, "repos_total": len(REPORT_REPOS),
        "with_exploded": exploded_repos, "with_rerouted": rerouted_repos, "with_ticking": ticking_repos,
        "with_exploited": exploited_repos, "with_contract_issue": contract_repos,
        "top_contract_issues": [{"title": t, "state": st, "repos": c} for (t, st), c in contract_counter.most_common(10)],
        "pct_exploded": round(100 * exploded_repos / n) if n else 0,
        "vulnerable_packages": total_vuln, "skippable": total_skip,
        "pct_skippable": round(100 * total_skip / total_vuln) if total_vuln else 0,
        "top_identifiers": [{"identifier": i, "vendor": v, "repos": c} for (i, v), c in ident_counter.most_common(12)],
        "vendors": [{"vendor": v, "count": c} for v, c in vendor_counter.most_common()],
        "repos": rows,
    }

"""The scan pipeline: Fetcher -> Inventory -> Breaks -> Advisories -> Analyst -> Reach -> Verdict.

One Celery task per scan (the repo snapshot lives on local disk for the scan's lifetime); inside it,
network-bound steps fan out over thread pools. Every step reports to the live agent feed.
"""

import logging
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select

from app.agents import analyst
from app.celery_app import celery
from app.config import settings
from app.db import session_scope
from app.models import Advisory, ContractRule, Deprecation, Finding, Repo, Scan
from app.scanner import breaks as B
from app.scanner import contracts as C
from app.scanner import inventory as I
from app.scanner import reach as R
from app.scanner import repo as G
from app.scanner import vulns as V
from app.tasks.events import emit

log = logging.getLogger(__name__)

SEV_RANK = {"critical": 4, "high": 3, "medium": 2, "low": 1, "": 0}
OSV_SEV = {"CRITICAL": "critical", "HIGH": "high", "MODERATE": "medium", "MEDIUM": "medium", "LOW": "low"}
PLATFORM_LABEL = {"openai": "OpenAI", "anthropic": "Anthropic", "gemini-api": "Google Gemini API", "vertex-ai": "Google Vertex AI",
                  "mistral": "Mistral", "cohere": "Cohere", "groq": "Groq", "aws-bedrock": "Amazon Bedrock",
                  "aws-lambda": "AWS Lambda", "github-actions": "GitHub Actions", "python": "Python", "nodejs": "Node.js"}


def new_public_id() -> str:
    return secrets.token_urlsafe(8).replace("-", "x").replace("_", "y")[:10]


def create_scan(full_name: str, ref: str = "HEAD", trigger: str = "web", api_key_id: int | None = None,
                reuse_minutes: int = 10) -> Scan:
    """Create (or reuse a very recent) scan for a repo and queue it."""
    key = full_name.lower()
    with session_scope() as db:
        repo = db.scalar(select(Repo).where(Repo.full_name == key))
        if not repo:
            repo = Repo(full_name=key, display_name=full_name)
            db.add(repo)
            db.flush()
        if reuse_minutes and trigger in ("web", "api"):
            since = datetime.now(timezone.utc) - timedelta(minutes=reuse_minutes)
            recent = db.scalar(select(Scan).where(Scan.repo_id == repo.id, Scan.ref == ref, Scan.created_at >= since,
                                                  Scan.status.in_(("queued", "running", "done"))).order_by(Scan.id.desc()))
            if recent:
                return recent
        scan = Scan(public_id=new_public_id(), repo_id=repo.id, ref=ref, trigger=trigger, api_key_id=api_key_id)
        db.add(scan)
        db.flush()
        scan_id = scan.id
    # people waiting on a page go first; bulk work (weekly report, daily watches) has its own queue and worker
    run.apply_async((scan_id,), queue="scan_bulk" if trigger in ("report", "watch") else "scan")
    with session_scope() as db:
        return db.get(Scan, scan_id)


def _deps_snapshot(db) -> list[dict]:
    rows = db.scalars(select(Deprecation))
    return [{"id": d.id, "vendor": d.vendor, "platform": d.platform, "identifier": d.identifier, "kind": d.kind,
             "status": d.status, "behavior": d.behavior, "shutdown_on": d.shutdown_on, "replacement": d.replacement,
             "quote": d.quote if d.quote_verified else "", "quote_verified": d.quote_verified, "source_url": d.source_url,
             "match_regex": d.match_regex} for d in rows]


def _set(scan_id: int, **fields) -> None:
    with session_scope() as db:
        s = db.get(Scan, scan_id)
        for k, v in fields.items():
            setattr(s, k, v)


@celery.task(name="scan.run", bind=True, max_retries=1, acks_late=True, soft_time_limit=20 * 60, time_limit=22 * 60)
def run(self, scan_id: int) -> dict:
    with session_scope() as db:
        scan = db.get(Scan, scan_id)
        if not scan or scan.status in ("done", "failed"):
            return {"skipped": True}
        repo = db.get(Repo, scan.repo_id)
        full_name, ref, public_id = repo.display_name or repo.full_name, scan.ref or "HEAD", scan.public_id
        # background scans skip the LLM advisory reading so the model quota goes to people using the app
        analyst_budget = 0 if scan.trigger in ("report", "watch") else settings.analyze_top_vulns
        scan.status, scan.stage = "running", "fetch"
        deps = _deps_snapshot(db)
        rules = [{"key": r.key, "vendor": r.vendor, "platform": r.platform, "model_regex": r.model_regex, "param": r.param,
                  "effect": r.effect, "replacement": r.replacement, "detect": r.detect or {}, "summary": r.summary,
                  "quote": r.quote, "source_url": r.source_url}
                 for r in db.scalars(select(ContractRule).where(ContractRule.quote_verified.is_(True)))]
    workdir = Path(settings.workspace_dir) / public_id
    today = datetime.now(timezone.utc).date()
    try:
        result = _pipeline(scan_id, full_name, ref, workdir, deps, today, analyst_budget, rules)
        return result
    except G.RepoError as exc:
        _set(scan_id, status="failed", error=str(exc), finished_at=datetime.now(timezone.utc))
        emit(scan_id, "Scout", str(exc), "error")
        return {"error": str(exc)}
    except Exception as exc:
        log.exception("scan %s failed", scan_id)
        _set(scan_id, status="failed", error="The scan hit an internal error. Try again in a minute.",
             finished_at=datetime.now(timezone.utc))
        emit(scan_id, "System", f"Scan failed: {type(exc).__name__}", "error")
        return {"error": repr(exc)}
    finally:
        G.cleanup(workdir)


def _pipeline(scan_id: int, full_name: str, ref: str, workdir: Path, deps: list[dict], today: date,
              analyst_budget: int = 12, rules: list[dict] | None = None) -> dict:
    t0 = datetime.now(timezone.utc)
    rref = G.parse_repo(full_name)
    rref.ref = ref or "HEAD"

    # ---------------------------------------------------------------- Fetcher
    emit(scan_id, "Scout", f"Downloading {rref.full_name} from GitHub")
    meta = G.repo_metadata(rref)
    if meta:
        with session_scope() as db:
            scan = db.get(Scan, scan_id)
            repo = db.get(Repo, scan.repo_id)
            repo.display_name, repo.stars, repo.description = meta["full_name"], meta["stars"], meta["description"]
            repo.default_branch = meta["default_branch"]
    fetched = G.fetch(rref, workdir)
    files = [rel for _, rel in G.iter_files(workdir)]
    _set(scan_id, commit_sha=fetched["commit_sha"], stage="inventory")
    emit(scan_id, "Scout", f"Read {fetched['files']:,} files at commit {fetched['commit_sha'][:7]}", "success",
         files=fetched["files"])

    # ---------------------------------------------------------------- Inventory
    packages, manifests = I.build_inventory(workdir, files)
    ecos = sorted({p.ecosystem for p in packages})
    if manifests:
        emit(scan_id, "Scout", f"Found {len(manifests)} lockfile{'s' if len(manifests) != 1 else ''} with "
             f"{len(packages):,} packages ({', '.join(ecos) or 'none parsed'})", "success")
    else:
        emit(scan_id, "Scout", "No lockfiles found, so dependency vulnerabilities can't be checked precisely", "warn")

    # ---------------------------------------------------------------- Breaks
    _set(scan_id, stage="breaks")
    emit(scan_id, "Warden", f"Checking code and config against {len(deps):,} retirements from "
         f"{len({d['platform'] for d in deps})} vendors")
    matcher = B.Matcher(deps, today, settings.horizon_days)
    by_platform: dict[str, dict] = {}
    for dd in deps:
        by_platform.setdefault(dd["platform"], {})[dd["identifier"]] = (dd["shutdown_on"], dd.get("replacement") or "")
    break_findings = B.scan_tree(workdir, files, matcher)
    from app.scanner.paths import examples_are_the_product
    examples_prod = examples_are_the_product(files)
    if examples_prod:
        emit(scan_id, "Warden", "This repo's code lives in examples, so examples are treated as production code")
        for bf in break_findings:
            for h in bf.hits:
                if h.scope == "example":
                    h.scope = "prod"
        for p in packages:
            if p.scope == "example":
                p.scope = "prod"
    break_rows = []
    for bf in break_findings:
        d = bf.dep
        state = B.state_of(d, today, settings.horizon_days)
        if not state:
            continue
        scope = bf.best_scope
        hard = bf.hardcoded
        when = d["shutdown_on"]
        days_left = (when - today).days if when else None
        sev = B.severity_of(state, scope, hard, days_left)
        label = PLATFORM_LABEL.get(d["platform"], d["vendor"])
        if d["kind"] == "language":
            name = f"{label} {d['identifier']}"
            title = (f"{name} reached end of security support on {when:%b %-d, %Y}" if state in ("unsupported", "exploded")
                     else f"{name} loses security support on {when:%b %-d, %Y} ({days_left} days)")
        elif state == "exploded":
            title = f"{d['identifier']} was shut down by {label}" + (f" on {when:%b %-d, %Y}" if when else "")
        elif state == "rerouted":
            title = f"{label} retired {d['identifier']} and now silently routes it to another model"
        elif state == "unsupported":
            title = f"{d['identifier']} is past end-of-support on {label}"
        elif state == "ticking":
            title = f"{d['identifier']} shuts down on {when:%b %-d, %Y} ({days_left} days)"
        else:
            title = f"{d['identifier']} is deprecated by {label}"
        fix_text = (f"Upgrade to {label} {d['replacement']}" if d["kind"] == "language" and d.get("replacement")
                    else _fix_text(d, by_platform.get(d["platform"], {}), today))
        hits = sorted(bf.hits, key=lambda h: ({"prod": 0, "example": 1, "test": 2}.get(h.scope, 3), h.strength != "hardcoded"))
        break_rows.append(dict(
            category="break", fingerprint=B.fingerprint("break", d["platform"], d["identifier"]), state=state, severity=sev,
            title=title, identifier=d["identifier"], vendor=d["platform"], deadline=when,
            fix=fix_text, quote=d.get("quote", ""), source_url=d.get("source_url", ""),
            locations=[{"path": h.path, "line": h.line, "code": h.code, "scope": h.scope, "strength": h.strength} for h in hits[:20]],
            details={"kind": d["kind"], "display": f"{label} {d['identifier']}" if d["kind"] == "language" else d["identifier"],
                     "behavior": d.get("behavior"), "scope": scope, "hardcoded": hard, "days_left": days_left,
                     "platform_label": label, "occurrences": len(bf.hits)},
            rank=SEV_RANK[sev] * 1000 + (500 if scope == "prod" else 0) + (200 if hard else 0) - (days_left or 0) // 10,
        ))
        if scope == "prod" and sev in ("critical", "high"):
            h = hits[0]
            emit(scan_id, "Warden", f"{title} — {h.path}:{h.line}", "warn", identifier=d["identifier"])
    n_prod = sum(1 for b in break_rows if b["details"]["scope"] == "prod")
    emit(scan_id, "Warden", f"{n_prod} retiring API{'s' if n_prod != 1 else ''} in production code"
         + (f", {len(break_rows) - n_prod} more in tests/examples" if len(break_rows) > n_prod else ""),
         "success" if n_prod == 0 else "warn")

    # ---------------------------------------------------------------- Contracts (what each LLM call sends)
    contract_rows = _contract_findings(scan_id, workdir, files, rules or [], packages, examples_prod)

    # ---------------------------------------------------------------- Advisories
    _set(scan_id, stage="advisories")
    sec_rows: list[dict] = []
    if packages:
        emit(scan_id, "Tracer", f"Looking up {len(packages):,} package versions in OSV.dev")
        keyed = {p.key: p for p in packages}
        osv_hits = V.osv_query(list(keyed.keys()))
        vuln_ids = sorted({vid for ids in osv_hits.values() for vid in ids})
        advisories = _load_advisories(vuln_ids)
        kev = V.kev_set()
        all_cves = sorted({c for a in advisories.values() for c in V.cves_of(a)})
        epss = V.epss(all_cves)
        emit(scan_id, "Tracer", f"{len(osv_hits)} vulnerable package version{'s' if len(osv_hits) != 1 else ''}, "
             f"{len(vuln_ids)} advisories; checking CISA's exploited-in-the-wild list and EPSS",
             "warn" if osv_hits else "success")

        # ------------------------------------------------------------ Reach (imports)
        index = R.CodeIndex(workdir, files, scopes=("prod", "example") if examples_prod else ("prod",))
        imports: dict[tuple, R.Usage] = {}
        for key in osv_hits:
            p = keyed[key]
            k2 = (p.ecosystem, p.name)
            if k2 not in imports:
                imports[k2] = R.usage_of(index, p.ecosystem, p.name, [])

        # ------------------------------------------------------------ Analyst (deep reads, cached per advisory)
        candidates = []
        for key, ids in osv_hits.items():
            p = keyed[key]
            for vid in ids:
                a = advisories.get(vid)
                if not a:
                    continue
                cves = V.cves_of(a)
                in_kev = any(c in kev for c in cves)
                sev, _ = V.severity_of(a)
                imp = imports[(p.ecosystem, p.name)].imported
                prio = (3 if in_kev else 0) + V.SEV_ORDER.get(sev, 0) + (2 if imp else 0) - (2 if p.dev else 0)
                candidates.append((prio, vid, p))
        need = []
        seen = set()
        for prio, vid, p in sorted(candidates, key=lambda x: -x[0]):
            if vid in seen:
                continue
            seen.add(vid)
            if advisories[vid].get("_analysis") is None and (imports[(p.ecosystem, p.name)].imported or prio >= 6):
                need.append((vid, p))
        need = need[:analyst_budget]
        if need:
            _set(scan_id, stage="analyst")
            emit(scan_id, "Tracer", f"Reading {len(need)} advisor{'ies' if len(need) != 1 else 'y'} to find the exact vulnerable functions")

            def work(item):
                vid, p = item
                res = analyst.analyze(advisories[vid], p.ecosystem, p.name)
                if res.get("model_ok"):  # never cache a failed reading (e.g. rate-limited), so it's retried next scan
                    with session_scope() as db:
                        adv = db.get(Advisory, vid)
                        adv.analysis, adv.analyzed_at = res, datetime.now(timezone.utc)
                advisories[vid]["_analysis"] = res
                if res.get("symbols"):
                    emit(scan_id, "Tracer", f"{vid} ({p.name}): vulnerable surface is {', '.join(res['symbols'][:3])}")
                return res

            with ThreadPoolExecutor(4) as ex:
                list(ex.map(work, need))

        # ------------------------------------------------------------ Reach (symbols) + Verdict
        _set(scan_id, stage="reach")
        for key, ids in osv_hits.items():
            p = keyed[key]
            syms = sorted({s for vid in ids for s in ((advisories.get(vid) or {}).get("_analysis") or {}).get("symbols", [])})
            usage = R.usage_of(index, p.ecosystem, p.name, syms) if syms else imports[(p.ecosystem, p.name)]
            vulns_out = []
            for vid in ids:
                a = advisories.get(vid)
                if not a:
                    continue
                cves = V.cves_of(a)
                sev_raw, cvss = V.severity_of(a)
                an = a.get("_analysis") or {}
                in_kev = [c for c in cves if c in kev]
                e = max((epss.get(c, {}).get("epss", 0) for c in cves), default=0)
                vsyms = set(an.get("symbols") or [])
                hit_locs = [loc for loc in usage.symbol_locations if loc.get("symbol") in vsyms] if vsyms else []
                if in_kev:
                    verdict = "exploited"
                elif p.dev and not usage.imported:
                    verdict = "dev_only"
                elif hit_locs:
                    verdict = "reachable"
                elif usage.imported and (an.get("whole_package") or not vsyms):
                    verdict = "imported"
                elif usage.imported:
                    verdict = "not_called"
                else:
                    verdict = "indirect"
                vulns_out.append({
                    "id": vid, "cves": cves, "summary": a.get("summary", ""), "severity": OSV_SEV.get(sev_raw, "medium"),
                    "cvss": cvss, "epss": round(e, 4), "kev": bool(in_kev), "kev_info": kev.get(in_kev[0]) if in_kev else None,
                    "fixed": V.fixed_versions(a, p.ecosystem, p.name), "verdict": verdict,
                    "plain": an.get("plain_summary") or "", "affected_when": an.get("affected_when") or "",
                    "symbols": sorted(vsyms), "symbol_locations": hit_locs[:5], "quote": an.get("quote") if an.get("quote_verified") else "",
                    "url": f"https://osv.dev/vulnerability/{vid}",
                })
            if not vulns_out:
                continue
            order = ["exploited", "reachable", "imported", "not_called", "indirect", "dev_only"]
            worst = min((v["verdict"] for v in vulns_out), key=order.index)
            top_sev = max((v["severity"] for v in vulns_out), key=lambda s: SEV_RANK[s])
            fixed_all = [f for v in vulns_out for f in v["fixed"]]
            fix = f"Upgrade {p.name} to {max(fixed_all, key=V._ver_key)} or later" if fixed_all else "No fixed version published yet; see the advisory for mitigations"
            n = len(vulns_out)
            title = f"{p.name} {p.version}: {n} vulnerabilit{'ies' if n != 1 else 'y'}"
            effective = top_sev if worst in ("exploited", "reachable", "imported") else (
                "medium" if top_sev in ("critical", "high") and worst == "not_called" else "low")
            if worst == "exploited":
                effective = "critical"
            locs = (usage.symbol_locations or usage.import_locations)[:6]
            sec_rows.append(dict(
                category="security", fingerprint=B.fingerprint("security", p.ecosystem, p.name, ",".join(sorted(v["id"] for v in vulns_out))),
                state=worst, severity=effective, title=title, identifier=f"{p.name}@{p.version}", vendor=p.ecosystem,
                deadline=None, fix=fix, quote="", source_url=vulns_out[0]["url"], locations=locs,
                details={"package": p.name, "version": p.version, "ecosystem": p.ecosystem, "dev": p.dev, "direct": p.direct,
                         "manifests": p.manifests[:5], "scope": p.scope, "imported": usage.imported,
                         "advisory_severity": top_sev, "vulns": sorted(vulns_out, key=lambda v: (-SEV_RANK[v["severity"]], v["id"]))},
                rank=SEV_RANK[effective] * 1000 + (900 if worst == "exploited" else 400 if worst == "reachable" else 200 if worst == "imported" else 0),
            ))
        n_ex = sum(1 for s in sec_rows if s["state"] == "exploited")
        n_re = sum(1 for s in sec_rows if s["state"] == "reachable")
        n_im = sum(1 for s in sec_rows if s["state"] == "imported")
        if sec_rows:
            emit(scan_id, "Tracer", f"{n_ex} exploited in the wild, {n_re} called by your code, {n_im} imported, "
                 f"{len(sec_rows) - n_ex - n_re - n_im} not reachable from your code", "warn" if (n_ex or n_re) else "success")

    # ---------------------------------------------------------------- Verdict
    _set(scan_id, stage="verdict")
    rows = contract_rows + break_rows + sec_rows
    summary = summarize(break_rows, sec_rows, today, contract_rows)
    with session_scope() as db:
        for r in rows:
            db.add(Finding(scan_id=scan_id, **r))
        scan = db.get(Scan, scan_id)
        scan.status, scan.stage, scan.finished_at = "done", "", datetime.now(timezone.utc)
        scan.summary = summary
        scan.stats = {"files": fetched["files"], "bytes": fetched["bytes"], "manifests": manifests, "packages": len(packages),
                      "ecosystems": ecos, "deprecations_checked": len(deps),
                      "seconds": round((datetime.now(timezone.utc) - t0).total_seconds(), 1)}
        repo = db.get(Repo, scan.repo_id)
        repo.latest_scan_id = scan_id
        trigger = scan.trigger
    emit(scan_id, "Marshal", summary["headline"], "success", grade=summary["grade"])
    if trigger == "watch":
        from app.tasks.notify import after_watch_scan
        after_watch_scan.delay(scan_id)
    return {"scan_id": scan_id, "grade": summary["grade"]}


CONTRACT_STATE = {"rejected": "rejected", "unsupported": "rejected", "ignored": "ignored", "replaced": "replaced", "shape": "shape",
                  "conditional": "conditional"}
CONTRACT_SEV = {"rejected": "critical", "ignored": "high", "shape": "high", "replaced": "medium", "upgrade": "medium",
                "conditional": "medium"}
MODEL_FAMILY = {"openai": "OpenAI", "anthropic": "Anthropic", "gemini-api": "Gemini"}


def _contract_findings(scan_id: int, workdir: Path, files: list[str], rules: list[dict], packages, examples_prod: bool) -> list[dict]:
    if not rules:
        return []
    emit(scan_id, "Warden", f"Checking every LLM call against {len(rules)} vendor rules for rejected and ignored parameters")
    sdk_versions = {(p.ecosystem, p.name.lower()): p.version for p in packages if p.scope == "prod"}
    grouped: dict[str, dict] = {}
    calls = 0
    for rel in files:
        if not rel.lower().endswith(C.CODE_EXT):
            continue
        try:
            text = (workdir / rel).read_text(errors="ignore")
        except OSError:
            continue
        if not C.CALL_RE.search(text) and not C.RAW_ENDPOINT.search(text):
            continue
        calls += len(C.find_calls(rel, text)) or (1 if C.RAW_ENDPOINT.search(text) else 0)
        for h in C.check_file(rel, text, rules, sdk_versions):
            scope = "prod" if (examples_prod and h.scope == "example") else h.scope
            r = h.rule
            state = CONTRACT_STATE.get(r["effect"], "rejected")
            if r["effect"] == "sdk":
                state = "rejected" if r.get("_sdk_active") else "upgrade"
            g = grouped.setdefault(r["key"] + "|" + state, {"rule": r, "state": state, "hits": [], "models": set()})
            g["models"].add(h.call.model or r.get("_models") or "the configured model")
            if len(g["hits"]) < 40 and not any(x["path"] == h.call.path and x["line"] == h.line for x in g["hits"]):
                g["hits"].append({"path": h.call.path, "line": h.line, "code": h.code, "scope": scope, "strength": "hardcoded"})
    rows = []
    for g in grouped.values():
        r, state = g["rule"], g["state"]
        hits = sorted(g["hits"], key=lambda x: {"prod": 0, "example": 1, "test": 2}.get(x["scope"], 3))
        scope = hits[0]["scope"] if hits else "prod"
        models = sorted(g["models"])
        model = models[0]
        vendor = MODEL_FAMILY.get(r["platform"], r["vendor"])
        p = r["param"]
        if state == "rejected" and r["effect"] == "sdk":
            title = f"`{p}` is rejected by the Anthropic API version your SDK ({r.get('_sdk_version')}) sends"
            fix = f"Remove `{p}` from Anthropic calls"
        elif state == "upgrade":
            title = f"`{p}` will be rejected when you upgrade the anthropic SDK to 2.0"
            fix = f"Remove `{p}` before upgrading anthropic to 2.0 (current: {r.get('_sdk_version')})"
        elif state == "rejected":
            title = f"{model} rejects `{p}`"
            fix = f"Rename `{p}` to `{r['replacement']}`" if r["replacement"] and r["replacement"].isidentifier() else (
                f"Remove `{p}`" + (f" and use {r['replacement']}" if r["replacement"] else ""))
        elif state == "conditional":
            title = f"`{p}` makes this call fail on {r.get('_models', 'reasoning models')}"
            fix = f"Send `{r['replacement']}` instead of `{p}` (or choose per model family)"
        elif state == "ignored":
            title = f"{model} silently ignores `{p}`"
            fix = f"Remove `{p}`: it has no effect on {model}, and future models reject it"
        elif state == "shape":
            title = f"{model} responses don't start with text: `{p}` reads the wrong block"
            fix = "Find the text block by type, e.g. next(b.text for b in msg.content if b.type == \"text\")"
        else:
            title = f"`{p}` is replaced by `{r['replacement']}` on {model}"
            fix = f"Replace `{p}` with `{r['replacement']}`"
        sev = CONTRACT_SEV.get(state, "high") if scope == "prod" else "low"
        rows.append(dict(
            category="break", fingerprint=B.fingerprint("contract", r["key"], state), state=state, severity=sev, title=title,
            identifier=p, vendor=r["platform"], deadline=None, fix=fix, quote=r["quote"], source_url=r["source_url"],
            locations=hits[:20],
            details={"kind": "contract", "display": f"{p} → {model}", "param": p, "models": models, "effect": r["effect"],
                     "rule": r["summary"], "scope": scope, "hardcoded": True, "platform_label": vendor,
                     "occurrences": len(g["hits"]), "sdk_version": r.get("_sdk_version"), "replacement": r["replacement"] or ""},
            rank={"critical": 4, "high": 3, "medium": 2, "low": 1}[sev] * 1000 + (600 if state == "rejected" else 300),
        ))
        if scope == "prod" and sev in ("critical", "high"):
            emit(scan_id, "Warden", f"{title} — {hits[0]['path']}:{hits[0]['line']}", "warn")
    n = sum(1 for x in rows if x["details"]["scope"] == "prod")
    emit(scan_id, "Warden", f"Checked {calls} LLM call{'s' if calls != 1 else ''}: {n} contract problem{'s' if n != 1 else ''} in production code",
         "warn" if n else "success")
    return rows


def _fix_text(d: dict, info: dict, today: date) -> str:
    repl = (d.get("replacement") or "").strip()
    if not repl:
        return ""
    target, hops = B.live_replacement(repl, info, today, skip={d["identifier"]})
    if target and hops:
        return f"Switch to {target} (the vendor's suggested {hops[0]} has since been retired too)"
    if target:
        return f"Switch to {target}"
    if hops:
        return f"The vendor suggested {hops[0]}, which has since been retired too. Pick a current model."
    return f"Vendor guidance: {repl}"


def _load_advisories(ids: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    if not ids:
        return out
    with session_scope() as db:
        for a in db.scalars(select(Advisory).where(Advisory.id.in_(ids))):
            out[a.id] = dict(a.raw, _analysis=a.analysis)
    missing = [i for i in ids if i not in out]

    def get(vid):
        try:
            return vid, V.osv_vuln(vid)
        except Exception:
            log.warning("osv fetch failed for %s", vid)
            return vid, None

    with ThreadPoolExecutor(12) as ex:
        fetched = list(ex.map(get, missing))
    with session_scope() as db:
        for vid, v in fetched:
            if not v:
                continue
            c = V.compact(v)
            sev, cvss = V.severity_of(v)
            db.merge(Advisory(id=vid, aliases=v.get("aliases") or [], summary=(v.get("summary") or "")[:1000],
                              severity=sev, cvss=cvss, raw=c))
            out[vid] = dict(c, _analysis=None)
    return out


def summarize(break_rows: list[dict], sec_rows: list[dict], today: date, contract_rows: list[dict] | None = None) -> dict:
    contract_rows = contract_rows or []
    cprod = [c for c in contract_rows if c["details"]["scope"] == "prod"]
    rejected = [c for c in cprod if c["state"] == "rejected"]
    ignored = [c for c in cprod if c["state"] in ("ignored", "shape")]
    prod_all = [b for b in break_rows if b["details"]["scope"] == "prod"]
    # headline numbers only count lines that actually set/pass the value; lists and catalogs are "mentioned"
    prod_breaks = [b for b in prod_all if b["details"]["hardcoded"]]
    mentioned = len(prod_all) - len(prod_breaks)
    exploded = [b for b in prod_breaks if b["state"] == "exploded"]
    rerouted = [b for b in prod_breaks if b["state"] == "rerouted"]
    unsupported = [b for b in prod_breaks if b["state"] == "unsupported"]
    ticking = sorted([b for b in prod_breaks if b["state"] == "ticking"], key=lambda b: b["deadline"])
    exploited = [s for s in sec_rows if s["state"] == "exploited"]
    reachable = [s for s in sec_rows if s["state"] == "reachable"]
    imported_bad = [s for s in sec_rows if s["state"] == "imported" and s["severity"] in ("critical", "high")]
    score = 100
    score -= min(45, 18 * len(exploded))
    score -= min(10, 2 * mentioned)
    score -= min(20, 8 * len(rerouted) + 5 * len(unsupported))
    score -= min(25, sum(12 if b["details"]["days_left"] <= 90 else 6 for b in ticking))
    score -= min(45, 18 * len(rejected))
    score -= min(20, 6 * len(ignored))
    score -= min(50, 30 * len(exploited))
    score -= min(30, 12 * sum(1 for s in reachable if s["severity"] in ("critical", "high")) + 5 * sum(1 for s in reachable if s["severity"] not in ("critical", "high")))
    score -= min(15, 5 * len(imported_bad))
    score = max(0, score)
    grade = "A" if score >= 90 else "B" if score >= 78 else "C" if score >= 62 else "D" if score >= 45 else "F"
    bombs = len(exploded) + len(rerouted) + len(ticking)
    next_bomb = ticking[0] if ticking else None

    def n(k, one, many):
        return f"{k} {one if k == 1 else many}"

    parts = []
    if rejected:
        parts.append(n(len(rejected), "call setting the model rejects", "call settings the model rejects"))
    if exploded:
        parts.append(n(len(exploded), "retired model still in use", "retired models still in use"))
    if exploited:
        parts.append(n(len(exploited), "vulnerability exploited in the wild", "vulnerabilities exploited in the wild"))
    if ignored:
        parts.append(n(len(ignored), "setting silently ignored", "settings silently ignored"))
    if rerouted:
        parts.append(n(len(rerouted), "model silently rerouted", "models silently rerouted"))
    if reachable and not exploited:
        parts.append(n(len(reachable), "vulnerable package your code calls", "vulnerable packages your code calls"))
    if not parts and ticking:
        parts.append(f"Nothing broken yet. {next_bomb['details'].get('display', next_bomb['identifier'])} shuts down in {next_bomb['details']['days_left']} days")
    headline = " · ".join(parts[:2]) if parts else "Nothing here will break on a vendor's schedule"
    headline = headline[0].upper() + headline[1:]
    return {
        "grade": grade, "score": score, "headline": headline, "bombs": bombs,
        "exploded": len(exploded), "rerouted": len(rerouted), "unsupported": len(unsupported), "ticking": len(ticking),
        "breaks_other": len(break_rows) - len(prod_all), "mentioned": mentioned,
        "rejected": len(rejected), "ignored": len(ignored), "contracts": len(cprod),
        "next_bomb": {"identifier": next_bomb["details"].get("display", next_bomb["identifier"]), "days_left": next_bomb["details"]["days_left"],
                      "date": next_bomb["deadline"].isoformat(), "vendor": next_bomb["details"]["platform_label"]} if next_bomb else None,
        "first_exploded": {"identifier": exploded[0]["details"].get("display", exploded[0]["identifier"]), "vendor": exploded[0]["details"]["platform_label"],
                           "date": exploded[0]["deadline"].isoformat() if exploded[0]["deadline"] else None} if exploded else None,
        "vulnerable_packages": len(sec_rows), "exploited": len(exploited), "reachable": len(reachable),
        "imported": sum(1 for s in sec_rows if s["state"] == "imported"),
        "not_reachable": sum(1 for s in sec_rows if s["state"] in ("indirect", "dev_only", "not_called")),
    }


@celery.task(name="scan.housekeeping")
def housekeeping() -> dict:
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=30)
    with session_scope() as db:
        stuck = db.scalars(select(Scan).where(Scan.status.in_(("queued", "running")), Scan.created_at < cutoff)).all()
        for s in stuck:
            s.status, s.error, s.finished_at = "failed", "Timed out. Please try again.", datetime.now(timezone.utc)
    return {"failed_stuck": len(stuck)}

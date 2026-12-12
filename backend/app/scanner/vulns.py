"""Vulnerability intelligence from free, open sources:
- OSV.dev (Google) — which package versions are vulnerable, fixed versions, references;
- CISA KEV — vulnerabilities attackers are exploiting in the wild right now;
- FIRST EPSS — probability a CVE gets exploited in the next 30 days.
"""

import json
import logging
import re

import httpx

from app.infra import cache_get, cache_set

log = logging.getLogger(__name__)

OSV = "https://api.osv.dev/v1"
KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
EPSS_URL = "https://api.first.org/data/v1/epss"

_client: httpx.Client | None = None


def http() -> httpx.Client:
    global _client
    if _client is None:
        _client = httpx.Client(timeout=httpx.Timeout(30, connect=10), headers={"User-Agent": "driftwatch-scanner"},
                               limits=httpx.Limits(max_connections=20))
    return _client


def osv_query(packages: list[tuple[str, str, str]]) -> dict[tuple[str, str, str], list[str]]:
    """[(ecosystem, name, version)] -> {key: [vuln ids]}. Uses /querybatch with pagination."""
    out: dict[tuple, list[str]] = {}
    for start in range(0, len(packages), 500):
        chunk = packages[start:start + 500]
        queries = [{"package": {"ecosystem": e, "name": n}, "version": v} for e, n, v in chunk]
        pending = list(range(len(chunk)))
        page_tokens: dict[int, str] = {}
        for _ in range(5):  # pagination rounds
            body = {"queries": [dict(queries[i], **({"page_token": page_tokens[i]} if i in page_tokens else {})) for i in pending]}
            resp = http().post(f"{OSV}/querybatch", json=body)
            resp.raise_for_status()
            results = resp.json().get("results", [])
            next_pending = []
            for idx, res in zip(pending, results):
                ids = [v["id"] for v in (res or {}).get("vulns", []) or []]
                if ids:
                    out.setdefault(chunk[idx], []).extend(ids)
                if (res or {}).get("next_page_token"):
                    page_tokens[idx] = res["next_page_token"]
                    next_pending.append(idx)
            if not next_pending:
                break
            pending = next_pending
    return out


def osv_vuln(vuln_id: str) -> dict:
    resp = http().get(f"{OSV}/vulns/{vuln_id}")
    resp.raise_for_status()
    return resp.json()


def kev_set() -> dict[str, dict]:
    cached = cache_get("kev:v1")
    if cached:
        return cached
    try:
        data = http().get(KEV_URL, timeout=60).json()
        kev = {v["cveID"]: {"added": v.get("dateAdded"), "name": v.get("vulnerabilityName"),
                            "ransomware": v.get("knownRansomwareCampaignUse") == "Known",
                            "due": v.get("dueDate")} for v in data.get("vulnerabilities", [])}
        cache_set("kev:v1", kev, ttl_s=12 * 3600)
        return kev
    except Exception:
        log.warning("KEV fetch failed", exc_info=True)
        return {}


def epss(cves: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    todo = []
    for c in cves:
        hit = cache_get(f"epss:{c}")
        if hit is not None:
            out[c] = hit
        else:
            todo.append(c)
    for start in range(0, len(todo), 80):
        batch = todo[start:start + 80]
        try:
            resp = http().get(EPSS_URL, params={"cve": ",".join(batch)})
            for row in resp.json().get("data", []):
                val = {"epss": float(row["epss"]), "percentile": float(row["percentile"])}
                out[row["cve"]] = val
                cache_set(f"epss:{row['cve']}", val, ttl_s=24 * 3600)
        except Exception:
            log.warning("EPSS fetch failed", exc_info=True)
    return out


def cves_of(v: dict) -> list[str]:
    ids = [v.get("id", "")] + list(v.get("aliases") or [])
    return sorted({i for i in ids if i.startswith("CVE-")})


SEV_ORDER = {"CRITICAL": 4, "HIGH": 3, "MODERATE": 2, "MEDIUM": 2, "LOW": 1}


def severity_of(v: dict) -> tuple[str, float | None]:
    sev = ((v.get("database_specific") or {}).get("severity") or "").upper()
    score = None
    for s in v.get("severity") or []:
        m = re.search(r"CVSS:[0-9.]+/", s.get("score", ""))
        if m:
            score = _cvss_base(s["score"])
    if not sev and score is not None:
        sev = "CRITICAL" if score >= 9 else "HIGH" if score >= 7 else "MODERATE" if score >= 4 else "LOW"
    return sev, score


def _cvss_base(vector: str) -> float | None:
    """Rough CVSS v3 base score from the vector (good enough for ranking; OSV rarely carries the number)."""
    try:
        m = dict(p.split(":") for p in vector.split("/")[1:])
        av = {"N": 0.85, "A": 0.62, "L": 0.55, "P": 0.2}[m["AV"]]
        ac = {"L": 0.77, "H": 0.44}[m["AC"]]
        scope_changed = m["S"] == "C"
        pr = {"N": 0.85, "L": 0.68 if scope_changed else 0.62, "H": 0.5 if scope_changed else 0.27}[m["PR"]]
        ui = {"N": 0.85, "R": 0.62}[m["UI"]]
        c, i, a = ({"H": 0.56, "L": 0.22, "N": 0}[m[k]] for k in ("C", "I", "A"))
        iss = 1 - (1 - c) * (1 - i) * (1 - a)
        impact = 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 if scope_changed else 6.42 * iss
        expl = 8.22 * av * ac * pr * ui
        if impact <= 0:
            return 0.0
        base = min((impact + expl) * (1.08 if scope_changed else 1), 10)
        return round(-(-base * 10 // 1) / 10, 1)
    except Exception:
        return None


def fixed_versions(v: dict, ecosystem: str, name: str) -> list[str]:
    out = []
    for aff in v.get("affected") or []:
        pkg = aff.get("package") or {}
        if pkg.get("ecosystem") != ecosystem or pkg.get("name", "").lower() != name.lower():
            continue
        for rng in aff.get("ranges") or []:
            for ev in rng.get("events") or []:
                if ev.get("fixed"):
                    out.append(ev["fixed"])
    return sorted(set(out), key=_ver_key)


def ecosystem_symbols(v: dict) -> list[str]:
    """Go advisories ship vulnerable symbols; others sometimes carry 'affected_functions'."""
    syms = []
    for aff in v.get("affected") or []:
        es = aff.get("ecosystem_specific") or {}
        for imp in es.get("imports") or []:
            for s in imp.get("symbols") or []:
                syms.append(s)
        for s in es.get("affected_functions") or []:
            syms.append(s)
    return sorted(set(syms))


def _ver_key(v: str):
    """Type-safe sort key: numeric parts compare numerically, pre-release tags sort before releases."""
    key = []
    for p in re.split(r"[.+-]", v):
        m = re.match(r"^(\d+)(.*)$", p)
        if m:
            key.append((1, int(m.group(1)), m.group(2) or "~"))
        else:
            key.append((0, 0, p))
    return key


def references(v: dict) -> list[dict]:
    return [{"type": r.get("type", ""), "url": r.get("url", "")} for r in v.get("references") or [] if r.get("url")]


def compact(v: dict) -> dict:
    """What we keep from a full OSV record."""
    return {k: v.get(k) for k in ("id", "summary", "details", "aliases", "severity", "database_specific", "affected",
                                   "references", "published", "modified")}


def to_json(obj) -> str:
    return json.dumps(obj, default=str)

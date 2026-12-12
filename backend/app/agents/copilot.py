"""Copilot: the chat agent. Tool-using, streaming, source-citing.

Tools reach the live web through Olostep (search, cited answers, page reads) and Defuse's own data
(retirement dataset, vulnerability intel, repo scans). Every tool call is streamed to the UI as a step.
"""

import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any, Callable, Iterator

import openai
from sqlalchemy import func, or_, select

from app.db import session_scope
from app.llm import client as llm
from app.models import Deprecation, Finding, Repo, Scan
from app.olostep import client as olostep
from app.scanner import vulns as V

log = logging.getLogger(__name__)

TURN_CREDIT_CAP = 60  # Olostep credits one chat turn may spend


class Budget:
    def __init__(self, cap: int):
        self.cap, self.spent = cap, 0

    def take(self, n: int) -> None:
        if self.spent + n > self.cap:
            raise RuntimeError("web budget for this answer is used up; answer with what you have")
        self.spent += n


# ---------------------------------------------------------------- tools


def t_web_search(budget: Budget, sources: list, query: str, domains: list[str] | None = None) -> dict:
    budget.take(olostep.COST["search"])
    links = olostep.search(query, limit=8, include_domains=domains or None)
    for l in links[:8]:
        sources.append({"title": l["title"], "url": l["url"]})
    return {"results": [{"title": l["title"], "url": l["url"], "snippet": (l.get("description") or "")[:300]} for l in links]}


def t_ask_web(budget: Budget, sources: list, question: str) -> dict:
    budget.take(olostep.COST["answer"])
    res = olostep.answer(question)
    srcs = res.get("sources") or []
    for s in srcs[:8]:
        url = s if isinstance(s, str) else (s.get("url") or "")
        if url:
            sources.append({"title": url.split("/")[2] if "//" in url else url, "url": url})
    return {"answer": res.get("answer"), "sources": srcs[:8]}


def t_read_page(budget: Budget, sources: list, url: str, focus: str = "") -> dict:
    if not re.match(r"^https?://", url):
        raise ValueError("url must start with http(s)://")
    budget.take(olostep.COST["scrape"])
    page = olostep.scrape(url, formats=["markdown"])
    md = page.get("markdown") or ""
    sources.append({"title": url.split("/")[2], "url": url})
    if focus and len(md) > 12000:
        # keep the paragraphs that mention the focus terms
        terms = [t.lower() for t in re.findall(r"[\w.-]{3,}", focus)]
        paras = md.split("\n\n")
        scored = sorted(range(len(paras)), key=lambda i: -sum(paras[i].lower().count(t) for t in terms))
        keep = sorted(scored[:40])
        md = "\n\n".join(paras[i] for i in keep)
    return {"url": url, "content": md[:12000], "truncated": len(md) > 12000}


def t_find_retirements(budget: Budget, sources: list, query: str = "", platform: str = "", upcoming_days: int = 0) -> dict:
    with session_scope() as db:
        q = select(Deprecation)
        if query:
            like = f"%{query.strip()}%"
            q = q.where(or_(Deprecation.identifier.ilike(like), Deprecation.replacement.ilike(like)))
        if platform:
            q = q.where(or_(Deprecation.platform.ilike(f"%{platform}%"), Deprecation.vendor.ilike(f"%{platform}%")))
        if upcoming_days:
            today = datetime.now(timezone.utc).date()
            q = q.where(Deprecation.shutdown_on >= today,
                        Deprecation.shutdown_on <= func.date(func.now()) + upcoming_days)
        rows = db.scalars(q.order_by(Deprecation.shutdown_on.desc().nullslast()).limit(40)).all()
        out = [{"identifier": d.identifier, "platform": d.platform, "status": d.status, "behavior": d.behavior,
                "shutdown_on": d.shutdown_on.isoformat() if d.shutdown_on else None, "replacement": d.replacement,
                "vendor_quote": d.quote if d.quote_verified else "", "source": d.source_url} for d in rows]
    for r in out[:3]:
        if r["source"]:
            sources.append({"title": f"{r['platform']} retirements", "url": r["source"]})
    return {"count": len(out), "retirements": out}


def t_check_package(budget: Budget, sources: list, ecosystem: str, name: str, version: str) -> dict:
    eco = {"pypi": "PyPI", "python": "PyPI", "pip": "PyPI", "npm": "npm", "node": "npm", "go": "Go", "golang": "Go",
           "cargo": "crates.io", "rust": "crates.io", "crates.io": "crates.io", "rubygems": "RubyGems", "ruby": "RubyGems",
           "packagist": "Packagist", "php": "Packagist"}.get(ecosystem.lower(), ecosystem)
    ids = V.osv_query([(eco, name, version)]).get((eco, name, version), [])
    kev = V.kev_set()
    out = []
    for vid in ids[:15]:
        v = V.osv_vuln(vid)
        cves = V.cves_of(v)
        sev, _ = V.severity_of(v)
        out.append({"id": vid, "cves": cves, "summary": v.get("summary", ""), "severity": sev,
                    "exploited_in_wild": any(c in kev for c in cves), "fixed_in": V.fixed_versions(v, eco, name)})
    if cves_all := sorted({c for o in out for c in o["cves"]}):
        scores = V.epss(cves_all)
        for o in out:
            o["epss"] = max((scores.get(c, {}).get("epss", 0) for c in o["cves"]), default=0)
    if out:
        sources.append({"title": f"OSV: {name}", "url": f"https://osv.dev/list?q={name}&ecosystem={eco}"})
    return {"package": f"{eco}:{name}@{version}", "vulnerabilities": out, "count": len(ids)}


def _scan_summary(public_id: str) -> dict:
    with session_scope() as db:
        s = db.scalar(select(Scan).where(Scan.public_id == public_id))
        if not s:
            return {"error": "scan not found"}
        repo = db.get(Repo, s.repo_id)
        findings = db.scalars(select(Finding).where(Finding.scan_id == s.id).order_by(Finding.rank.desc()).limit(15)).all()
        return {"scan_id": s.public_id, "repo": repo.display_name, "status": s.status, "error": s.error, "summary": s.summary,
                "report_url": f"/scan/{s.public_id}",
                "top_findings": [{"category": f.category, "state": f.state, "severity": f.severity, "title": f.title,
                                  "fix": f.fix, "where": [f"{l['path']}:{l['line']}" for l in (f.locations or [])[:3]]}
                                 for f in findings]}


def t_scan_repo(budget: Budget, sources: list, repo: str, on_progress: Callable[[str], None] | None = None) -> dict:
    from app.scanner.repo import parse_repo
    from app.tasks.scan import create_scan

    ref = parse_repo(repo)
    scan = create_scan(ref.full_name, trigger="chat")
    deadline = time.monotonic() + 150
    while time.monotonic() < deadline:
        with session_scope() as db:
            s = db.get(Scan, scan.id)
            status, stage = s.status, s.stage
        if status in ("done", "failed"):
            break
        if on_progress:
            on_progress(stage)
        time.sleep(2)
    return _scan_summary(scan.public_id)


def t_get_scan(budget: Budget, sources: list, scan_id: str) -> dict:
    return _scan_summary(scan_id)


TOOLS: dict[str, dict] = {
    "web_search": {"fn": t_web_search, "label": lambda a: f"Searching the web for “{a.get('query', '')}”",
                   "description": "Search the live web (via Olostep). Returns titles, URLs and snippets. Use for news, changelogs, docs, GitHub issues, release notes.",
                   "parameters": {"type": "object", "properties": {
                       "query": {"type": "string"},
                       "domains": {"type": "array", "items": {"type": "string"}, "description": "optional: restrict to these domains, e.g. ['github.com']"}},
                       "required": ["query"]}},
    "ask_web": {"fn": t_ask_web, "label": lambda a: f"Asking the web: “{a.get('question', '')}”",
                "description": "Get a researched answer with citations from the live web (via Olostep Answers). Costs more than web_search; use for factual questions that need synthesis across sources.",
                "parameters": {"type": "object", "properties": {"question": {"type": "string"}}, "required": ["question"]}},
    "read_page": {"fn": t_read_page, "label": lambda a: f"Reading {a.get('url', '')}",
                  "description": "Fetch any URL as clean markdown (via Olostep, handles JS sites). Use to read docs, changelogs, advisories, GitHub files.",
                  "parameters": {"type": "object", "properties": {
                      "url": {"type": "string"},
                      "focus": {"type": "string", "description": "optional keywords to focus on in long pages"}},
                      "required": ["url"]}},
    "find_retirements": {"fn": t_find_retirements, "label": lambda a: "Looking up retirements" + (f" for “{a.get('query') or a.get('platform')}”" if (a.get('query') or a.get('platform')) else ""),
                         "description": "Query Defuse's verified dataset of retiring AI models, runtimes and CI actions (OpenAI, Anthropic, Gemini API, Vertex AI, Mistral, Cohere, Groq, Bedrock, AWS Lambda, GitHub Actions). Filter by identifier substring, platform/vendor, or upcoming_days.",
                         "parameters": {"type": "object", "properties": {
                             "query": {"type": "string", "description": "identifier substring, e.g. 'gpt-4' or 'claude-3'"},
                             "platform": {"type": "string", "description": "e.g. openai, anthropic, gemini-api, vertex-ai, aws-lambda, github-actions"},
                             "upcoming_days": {"type": "integer", "description": "only retirements shutting down within N days from today"}}}},
    "check_package": {"fn": t_check_package, "label": lambda a: f"Checking {a.get('name', '')} {a.get('version', '')} for vulnerabilities",
                      "description": "Check one dependency version against OSV.dev, CISA's exploited-in-the-wild list and EPSS.",
                      "parameters": {"type": "object", "properties": {
                          "ecosystem": {"type": "string", "description": "npm, PyPI, Go, crates.io, RubyGems, Packagist"},
                          "name": {"type": "string"}, "version": {"type": "string"}},
                          "required": ["ecosystem", "name", "version"]}},
    "scan_repo": {"fn": t_scan_repo, "label": lambda a: f"Scanning {a.get('repo', '')}",
                  "description": "Run a full Defuse scan of a public GitHub repo (retired APIs + vulnerabilities). Takes 10-90 seconds. Returns summary and top findings.",
                  "parameters": {"type": "object", "properties": {"repo": {"type": "string", "description": "owner/name or GitHub URL"}}, "required": ["repo"]}},
    "get_scan": {"fn": t_get_scan, "label": lambda a: "Opening scan report",
                 "description": "Read an existing Defuse scan by its id.",
                 "parameters": {"type": "object", "properties": {"scan_id": {"type": "string"}}, "required": ["scan_id"]}},
}

SYSTEM = """You are Defuse Copilot, an engineering assistant for keeping software stacks from breaking or getting hacked.
You help with: retiring AI models/APIs/runtimes/CI actions, dependency vulnerabilities, upgrade paths, vendor changelogs,
and general technical research on the live web.

Today is {today}.

How to work:
- Use tools to get facts; never guess dates, versions or retirement status. Prefer find_retirements for model/runtime retirements,
  check_package for a dependency version, scan_repo for a GitHub repo, web_search/read_page for anything on the live web,
  ask_web for a cited synthesis when search+read would take many steps.
- Be efficient: usually 1-4 tool calls. Read a page only when snippets are not enough.
- Answer concisely in Markdown: lead with the answer, then specifics (dates, versions, file:line), then what to do.
- Cite sources inline as Markdown links [title](url) using URLs you actually retrieved. Never invent URLs.
- If something is uncertain or a source disagrees, say so.
- Plain professional tone. No emojis. Use short headings only when the answer has several parts.
{context}"""


def _history_messages(history: list[dict]) -> list[dict]:
    out = []
    for m in history[-12:]:
        if m["role"] in ("user", "assistant") and m.get("content"):
            out.append({"role": m["role"], "content": m["content"][:6000]})
    return out


def run(question: str, history: list[dict], context: str = "", max_rounds: int = 6) -> Iterator[dict]:
    """Yields events: {type: step|step_done|delta|sources|error|done, ...}."""
    budget = Budget(TURN_CREDIT_CAP)
    sources: list[dict] = []
    today = datetime.now(timezone.utc).date().isoformat()
    convo = [{"role": "system", "content": SYSTEM.format(today=today, context=("\nContext: " + context) if context else "")}]
    convo += _history_messages(history)
    convo.append({"role": "user", "content": question})
    specs = [{"type": "function", "function": {"name": n, "description": t["description"], "parameters": t["parameters"]}}
             for n, t in TOOLS.items()]
    targets = llm.chain("smart")
    t_index = 0
    for round_no in range(max_rounds + 1):
        offer_tools = round_no < max_rounds
        while True:
            t = targets[t_index]
            try:
                kwargs: dict[str, Any] = {"messages": convo, "max_tokens": 8000}
                if offer_tools:
                    kwargs.update(tools=specs, tool_choice="auto")
                resp = llm._call(t, "smart", "copilot", **kwargs)
                break
            except (openai.APIError, TimeoutError) as exc:
                log.warning("copilot model %s failed: %s", t.model, exc)
                t_index += 1
                if t_index >= len(targets):
                    yield {"type": "error", "message": "The AI models are busy right now. Try again in a minute."}
                    return
        msg = resp.choices[0].message
        calls = msg.tool_calls or []
        if not calls:
            text = (msg.content or "").strip() or "I couldn't produce an answer. Try rephrasing the question."
            for i in range(0, len(text), 24):
                yield {"type": "delta", "text": text[i:i + 24]}
            yield {"type": "sources", "sources": _dedupe(sources)}
            yield {"type": "done", "credits": budget.spent}
            return
        turn = msg.model_dump(exclude_none=True)
        turn.setdefault("content", "")
        convo.append(turn)
        for c in calls:
            name = c.function.name
            try:
                args = json.loads(c.function.arguments or "{}")
            except ValueError:
                args = {}
            tool = TOOLS.get(name)
            label = tool["label"](args) if tool else name
            step_id = c.id
            yield {"type": "step", "id": step_id, "tool": name, "label": label, "args": args}
            started = time.monotonic()
            try:
                if not tool:
                    raise ValueError(f"unknown tool {name}")
                result = tool["fn"](budget, sources, **args)
                ok = "error" not in result if isinstance(result, dict) else True
            except Exception as exc:
                result, ok = {"error": str(exc)[:400]}, False
            yield {"type": "step_done", "id": step_id, "ok": ok, "ms": int((time.monotonic() - started) * 1000),
                   "summary": _summarize(name, result)}
            convo.append({"role": "tool", "tool_call_id": c.id, "content": json.dumps(result, default=str)[:14000]})
    yield {"type": "error", "message": "I ran out of steps for this question."}


def _dedupe(sources: list[dict]) -> list[dict]:
    seen, out = set(), []
    for s in sources:
        u = s.get("url")
        if u and u not in seen:
            seen.add(u)
            out.append(s)
    return out[:12]


def _summarize(name: str, result: Any) -> str:
    if not isinstance(result, dict):
        return ""
    if result.get("error"):
        return result["error"][:160]
    if name == "web_search":
        return f"{len(result.get('results', []))} results"
    if name == "read_page":
        return f"{len(result.get('content', '')):,} characters"
    if name == "find_retirements":
        return f"{result.get('count', 0)} matching retirements"
    if name == "check_package":
        n = result.get("count", 0)
        ex = sum(1 for v in result.get("vulnerabilities", []) if v.get("exploited_in_wild"))
        return f"{n} known vulnerabilities" + (f", {ex} exploited in the wild" if ex else "")
    if name in ("scan_repo", "get_scan"):
        s = result.get("summary") or {}
        return s.get("headline") or result.get("status", "")
    if name == "ask_web":
        return f"answer with {len(result.get('sources', []))} sources"
    return ""

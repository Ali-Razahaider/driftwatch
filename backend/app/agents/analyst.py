"""Analyst agent: reads a security advisory and works out *what exactly* is vulnerable.

Input: the OSV record. If its text is too thin to name the vulnerable function, the agent fetches the
best reference (GitHub advisory, fix commit or PR) with Olostep and reads that too. Output is cached per
advisory, so each advisory is read once for every repo that ever depends on it.
"""

import logging
import re

from pydantic import BaseModel, Field

from app.agents.librarian import verify_quote
from app.llm import client as llm
from app.olostep import client as olostep
from app.scanner.vulns import ecosystem_symbols, references

log = logging.getLogger(__name__)


class AdvisoryReading(BaseModel):
    plain_summary: str = Field(description="one or two plain-English sentences: what an attacker can do, for a busy developer")
    vulnerable_symbols: list[str] = Field(description="functions/methods/classes as a developer would call them, e.g. 'yaml.load', '_.template', 'Environment.from_string'. Empty if the whole package is affected or unknown.")
    affected_when: str = Field(description="the condition under which an app is actually exposed, in one sentence (e.g. 'only if you parse untrusted YAML with the default Loader')")
    whole_package: bool = Field(description="true if merely having the package installed/loaded is enough to be exposed")
    quote: str = Field(description="short verbatim excerpt from the advisory text supporting the symbols/condition")


SYSTEM = """You are a security engineer triaging a dependency advisory for application developers.
From the advisory text, identify the exact vulnerable API surface a developer's code would call, and the
condition under which an application is really exposed. Be concrete and conservative: only list symbols the
text names or clearly implies. Never invent function names. quote must be copied verbatim from the text."""

THIN = 500


def _best_reference(v: dict) -> str | None:
    refs = references(v)
    for kind in ("ADVISORY", "FIX", "WEB", "REPORT"):
        for r in refs:
            u = r["url"]
            if r["type"] == kind and ("github.com" in u or "gitlab" in u or "snyk.io" in u or "huntr" in u):
                if "nvd.nist.gov" in u:
                    continue
                return u
    return refs[0]["url"] if refs else None


def analyze(v: dict, ecosystem: str, package: str, *, allow_fetch: bool = True) -> dict:
    text = f"Advisory {v.get('id')} for {ecosystem} package {package}\nSummary: {v.get('summary', '')}\n\n{(v.get('details') or '')[:12000]}"
    known = ecosystem_symbols(v)
    fetched_from = None
    if len(v.get("details") or "") < THIN and allow_fetch and not known:
        url = _best_reference(v)
        if url:
            try:
                page = olostep.scrape(url, formats=["markdown"])
                md = (page.get("markdown") or "")[:15000]
                if md:
                    text += f"\n\n--- Reference page ({url}) ---\n{md}"
                    fetched_from = url
            except Exception as exc:
                log.info("reference fetch failed for %s: %s", url, exc)
    try:
        r = llm.structured([{"role": "system", "content": SYSTEM}, {"role": "user", "content": text}],
                           AdvisoryReading, tier="fast", what=f"analyst:{v.get('id')}", max_tokens=6000)
    except Exception as exc:
        log.warning("analyst failed for %s: %s", v.get("id"), exc)
        return {"symbols": known, "whole_package": not known, "plain_summary": v.get("summary", ""), "affected_when": "",
                "quote": "", "quote_verified": False, "source_url": fetched_from, "model_ok": False}
    symbols = sorted(set(known) | {s.strip() for s in r.vulnerable_symbols if s.strip() and len(s) < 120})
    symbols = [s for s in symbols if not re.search(r"\s", s.strip("() "))]
    return {"symbols": symbols, "whole_package": r.whole_package and not symbols, "plain_summary": r.plain_summary.strip(),
            "affected_when": r.affected_when.strip(), "quote": r.quote.strip()[:400],
            "quote_verified": verify_quote(r.quote, text), "source_url": fetched_from, "model_ok": True}

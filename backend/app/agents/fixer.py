"""Fixer agent: proposes a minimal patch for one finding.

It reads the affected files at the scanned commit, asks the LLM for line edits, and keeps only edits whose
"before" line matches the real file exactly — so the patch always applies to that commit.
"""

import difflib
import logging

import httpx
from pydantic import BaseModel, Field

from app.llm import client as llm

log = logging.getLogger(__name__)


class Edit(BaseModel):
    path: str
    line: int = Field(description="1-based line number in the file")
    before: str = Field(description="the exact current line, copied verbatim")
    after: str = Field(description="the replacement line (same indentation)")


class FixPlan(BaseModel):
    summary: str = Field(description="one or two sentences: what the patch changes and why")
    edits: list[Edit]
    caveats: list[str] = Field(description="things the developer must check (behaviour/API differences, tests to run); empty if none")


SYSTEM = """You are a senior engineer writing the smallest safe patch for one finding from a code scan.
Rules:
- Only edit the lines shown. Copy `before` exactly as it appears (including indentation); keep indentation in `after`.
- For a retired model/runtime/action: switch to the given replacement. If the replacement is a different model family
  with different capabilities, still switch but add a caveat. Do not touch unrelated lines, comments or tests unless shown.
- For a vulnerable dependency: bump the version in the manifest line to the fixed version (keep the version-spec style).
- If no safe edit is possible from what is shown, return no edits and explain in caveats."""


def _raw(repo: str, sha: str, path: str) -> str | None:
    try:
        r = httpx.get(f"https://raw.githubusercontent.com/{repo}/{sha or 'HEAD'}/{path}", timeout=20,
                      headers={"User-Agent": "defuse-fixer"}, follow_redirects=True)
        if r.status_code == 200 and len(r.content) < 1_500_000:
            return r.text
    except httpx.HTTPError:
        pass
    return None


def _manifest_locations(repo: str, sha: str, package: str, manifests: list[str]) -> list[dict]:
    """For security findings: find the line declaring the package in human-edited manifests."""
    cands = []
    for m in manifests:
        base = m.rsplit("/", 1)[-1]
        folder = m.rsplit("/", 1)[0] + "/" if "/" in m else ""
        if base in ("package-lock.json", "yarn.lock", "pnpm-lock.yaml"):
            cands.append(folder + "package.json")
        elif base in ("poetry.lock", "uv.lock"):
            cands.append(folder + "pyproject.toml")
        elif base == "Pipfile.lock":
            cands.append(folder + "Pipfile")
        else:
            cands.append(m)
    out = []
    for path in dict.fromkeys(cands):
        text = _raw(repo, sha, path)
        if not text:
            continue
        for i, line in enumerate(text.splitlines(), 1):
            low = line.lower()
            if package.lower() in low and any(ch.isdigit() for ch in line):
                out.append({"path": path, "line": i, "code": line})
                break
    return out


def resolve_replacement(platform: str, identifier: str, replacement: str) -> tuple[str, list[str]]:
    """Follow the vendor's replacement chain through the dataset until it reaches a model that isn't retired.
    Returns (suggested replacement, retired IDs on this platform that must not be used)."""
    import re as _re
    from datetime import datetime, timezone

    from sqlalchemy import select

    from app.db import session_scope
    from app.models import Deprecation

    today = datetime.now(timezone.utc).date()
    with session_scope() as db:
        rows = db.scalars(select(Deprecation).where(Deprecation.platform == platform)).all()
        info = {r.identifier: (r.shutdown_on, r.replacement) for r in rows}
    retired = sorted(i for i, (when, _) in info.items() if when and when <= today)
    current, seen = replacement, {identifier}
    for _ in range(6):
        tokens = [t for t in _re.findall(r"[A-Za-z0-9][\w.:/-]*[\w]", current or "")
                  if any(ch.isdigit() for ch in t) and any(c in t for c in "-/.")]
        live = next((t for t in tokens if t not in info or not info[t][0] or info[t][0] > today), None)
        if live:
            return live, retired  # first option the vendor offers that is still available
        hop = next((t for t in tokens if t in info and t not in seen), None)
        if not hop:
            break
        seen.add(hop)
        current = info[hop][1] or ""
    return current, retired


def propose(finding: dict, repo: str, sha: str) -> dict:
    d = finding.get("details") or {}
    locs = [l for l in finding.get("locations") or [] if l.get("scope", "prod") == "prod"] or finding.get("locations") or []
    if finding["category"] == "security":
        locs = _manifest_locations(repo, sha, d.get("package", ""), d.get("manifests") or []) or locs
    files: dict[str, list[str]] = {}
    for l in locs[:6]:
        if l["path"] not in files:
            text = _raw(repo, sha, l["path"])
            if text is not None:
                files[l["path"]] = text.splitlines()
    if not files:
        return {"summary": "", "patch": "", "edits": [], "caveats": ["Couldn't read the affected files from GitHub."]}

    ctx = []
    for path, lines in files.items():
        wanted = sorted({l["line"] for l in locs if l["path"] == path})
        shown = set()
        for ln in wanted:
            shown.update(range(max(1, ln - 8), min(len(lines), ln + 8) + 1))
        block = "\n".join(f"{n:>5}| {lines[n - 1]}" for n in sorted(shown))
        ctx.append(f"### {path}\n{block}")
    if finding["category"] == "break":
        vendor_repl = (finding.get("fix") or "").removeprefix("Switch to ").strip()
        target, retired = resolve_replacement(finding.get("vendor", ""), finding["identifier"], vendor_repl)
        problem = (f"`{finding['identifier']}` ({d.get('platform_label')}) state={finding['state']}, shutdown {finding.get('deadline')}. "
                   f"Use this replacement: {target or 'not specified by vendor; pick a current model and add a caveat'}. "
                   f"Never use any of these retired IDs: {', '.join(retired[:80])}. Vendor note: {finding.get('quote', '')[:300]}")
    else:
        problem = f"Dependency {d.get('package')} {d.get('version')} ({d.get('ecosystem')}) is vulnerable. {finding.get('fix')}"
    plan = llm.structured([{"role": "system", "content": SYSTEM},
                           {"role": "user", "content": f"Finding: {problem}\n\nFiles (line-numbered):\n\n" + "\n\n".join(ctx)}],
                          FixPlan, tier="smart", what="fixer", max_tokens=12000)

    # keep only edits that match the real file, then build a unified diff per file
    applied: dict[str, list[str]] = {p: list(v) for p, v in files.items()}
    kept = []
    for e in plan.edits:
        lines = applied.get(e.path)
        if not lines or not (1 <= e.line <= len(lines)):
            continue
        if lines[e.line - 1].strip() != e.before.strip() or e.before.strip() == e.after.strip():
            continue
        indent = lines[e.line - 1][: len(lines[e.line - 1]) - len(lines[e.line - 1].lstrip())]
        lines[e.line - 1] = e.after if e.after.startswith(indent) else indent + e.after.lstrip()
        kept.append(e.model_dump())
    patch = ""
    for path in files:
        if applied[path] != files[path]:
            patch += "".join(difflib.unified_diff([l + "\n" for l in files[path]], [l + "\n" for l in applied[path]],
                                                  fromfile=f"a/{path}", tofile=f"b/{path}", n=3))
    return {"summary": plan.summary.strip(), "patch": patch, "edits": kept, "caveats": [c for c in plan.caveats if c.strip()][:5],
            "rejected": len(plan.edits) - len(kept)}

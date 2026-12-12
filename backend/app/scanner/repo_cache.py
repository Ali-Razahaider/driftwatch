"""Short-lived repo snapshots for the agent: read and search the code at the exact scanned commit.

Snapshots are fetched from GitHub (same safe streaming as scans), cached on the shared workspace volume,
and evicted after a few hours. Nothing is executed.
"""

import os
import re
import shutil
import time
from pathlib import Path

from app.config import settings
from app.infra import redis_lock
from app.scanner import repo as G

TTL_S = 6 * 3600
MAX_SNAPSHOTS = 25


def _root() -> Path:
    p = Path(settings.workspace_dir) / "cache"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _evict() -> None:
    entries = sorted((d for d in _root().iterdir() if d.is_dir()), key=lambda d: d.stat().st_mtime)
    now = time.time()
    for i, d in enumerate(entries):
        if now - d.stat().st_mtime > TTL_S or i < len(entries) - MAX_SNAPSHOTS:
            shutil.rmtree(d, ignore_errors=True)


def ensure(full_name: str, sha: str) -> Path:
    owner, name = full_name.split("/", 1)
    ref = sha or "HEAD"
    dest = _root() / f"{owner}__{name}__{ref[:12]}".replace("/", "_")
    done = dest / ".defuse-ok"
    if done.exists():
        os.utime(dest)
        return dest
    with redis_lock(f"snapshot:{dest.name}", ttl_s=600, wait_s=300) as got:
        if done.exists():
            return dest
        if not got:
            raise RuntimeError("snapshot is being prepared, try again in a moment")
        G.fetch(G.RepoRef(owner=owner, name=name, ref=ref), dest)
        done.write_text("ok")
    _evict()
    return dest


def _safe(root: Path, rel: str) -> Path:
    p = (root / rel.lstrip("/")).resolve()
    if not str(p).startswith(str(root.resolve())):
        raise ValueError("path outside the repository")
    return p


def list_files(root: Path, contains: str = "", limit: int = 200) -> dict:
    out, total = [], 0
    needle = contains.lower()
    for _, rel in G.iter_files(root):
        if rel == ".defuse-ok":
            continue
        if needle and needle not in rel.lower():
            continue
        total += 1
        if len(out) < limit:
            out.append(rel)
    return {"total": total, "files": sorted(out)}


def read_file(root: Path, path: str, start: int = 1, end: int | None = None) -> dict:
    p = _safe(root, path)
    if not p.is_file():
        raise ValueError(f"{path} not found in the repository (it may be binary, too large, or in a skipped folder)")
    lines = p.read_text(errors="ignore").splitlines()
    start = max(1, int(start or 1))
    end = min(len(lines), int(end) if end else start + 199)
    body = "\n".join(f"{n:>5}| {lines[n - 1]}" for n in range(start, end + 1))
    return {"path": path, "total_lines": len(lines), "start": start, "end": end, "content": body[:16000]}


def search(root: Path, pattern: str, regex: bool = False, path_contains: str = "", limit: int = 40) -> dict:
    rx = re.compile(pattern if regex else re.escape(pattern), re.I)
    hits, files_hit = [], set()
    for full, rel in G.iter_files(root):
        if rel == ".defuse-ok" or (path_contains and path_contains.lower() not in rel.lower()):
            continue
        try:
            if full.stat().st_size > 800_000:
                continue
            text = full.read_text(errors="ignore")
        except OSError:
            continue
        if not rx.search(text):
            continue
        for i, line in enumerate(text.splitlines(), 1):
            if rx.search(line):
                files_hit.add(rel)
                if len(hits) < limit:
                    hits.append({"path": rel, "line": i, "code": line.strip()[:200]})
    return {"matches": hits, "files": len(files_hit), "truncated": len(hits) >= limit}

"""Fetch a public GitHub repo snapshot into the workspace — safely.

Only regular text-ish files are written, paths are normalised (no traversal, no symlinks), and size
limits are enforced while streaming, so a hostile or huge repo cannot fill the disk. Nothing from the
repo is ever executed: the scanners only read files.
"""

import logging
import os
import re
import shutil
import tarfile
import time
from dataclasses import dataclass
from pathlib import Path

import httpx

from app.config import settings

log = logging.getLogger(__name__)

REPO_RE = re.compile(r"^(?:https?://)?(?:www\.)?(?:github\.com/)?([A-Za-z0-9-]{1,39})/([A-Za-z0-9._-]{1,100}?)(?:\.git)?/?(?:[#?].*)?$")
REF_RE = re.compile(r"^(?:https?://)?(?:www\.)?github\.com/[^/]+/[^/]+/tree/([A-Za-z0-9._/-]{1,200})/?$")

SKIP_DIRS = {"node_modules", ".git", "vendor", "dist", "build", ".next", "site-packages", "__pycache__", ".venv",
             "venv", "bower_components", ".yarn", "target", ".gradle", "Pods", "third_party", "third-party", "coverage"}
BINARY_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz", ".tgz", ".jar", ".woff", ".woff2",
              ".ttf", ".otf", ".eot", ".mp4", ".mp3", ".wav", ".mov", ".so", ".dll", ".dylib", ".exe", ".bin", ".wasm",
              ".pyc", ".class", ".o", ".a", ".psd", ".sketch", ".fig", ".bmp", ".tiff", ".svgz", ".onnx", ".pt", ".safetensors",
              ".parquet", ".npy", ".npz", ".h5", ".db", ".sqlite", ".min.js", ".map"}
MAX_FILE_BYTES = 1_500_000  # lockfiles can be big; source files rarely are


class RepoError(RuntimeError):
    """User-facing error (shown on the scan page)."""


@dataclass
class RepoRef:
    owner: str
    name: str
    ref: str = "HEAD"

    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.name}"


def parse_repo(text: str) -> RepoRef:
    text = (text or "").strip()
    ref = "HEAD"
    m_ref = REF_RE.match(text)
    if m_ref:
        ref = m_ref.group(1)
        text = text.split("/tree/")[0]
    m = REPO_RE.match(text)
    if not m:
        raise RepoError("Paste a public GitHub repo, like vercel/next.js or https://github.com/owner/repo")
    owner, name = m.group(1), m.group(2)
    return RepoRef(owner=owner, name=name, ref=ref)


def _gh_headers() -> dict:
    h = {"Accept": "application/vnd.github+json", "User-Agent": "defuse-scanner"}
    if settings.github_token:
        h["Authorization"] = f"Bearer {settings.github_token}"
    return h


def repo_metadata(ref: RepoRef) -> dict | None:
    """Stars/description/default branch. Optional: returns None when rate-limited or unavailable."""
    try:
        resp = httpx.get(f"https://api.github.com/repos/{ref.full_name}", headers=_gh_headers(), timeout=15)
    except httpx.HTTPError:
        return None
    if resp.status_code == 404:
        raise RepoError(f"GitHub says {ref.full_name} doesn't exist or is private. Driftwatch scans public repos.")
    if resp.status_code != 200:
        return None
    d = resp.json()
    if d.get("private"):
        raise RepoError("That repo is private. Driftwatch scans public repos.")
    return {"full_name": d["full_name"], "stars": d.get("stargazers_count", 0), "description": d.get("description") or "",
            "default_branch": d.get("default_branch") or "main", "archived": d.get("archived", False),
            "size_kb": d.get("size", 0)}


def _safe_rel(name: str) -> str | None:
    parts = name.split("/", 1)
    if len(parts) < 2 or not parts[1]:
        return None
    rel = os.path.normpath(parts[1])
    if rel.startswith("..") or os.path.isabs(rel):
        return None
    segs = rel.split(os.sep)
    if any(s in SKIP_DIRS for s in segs[:-1]):
        return None
    low = rel.lower()
    if any(low.endswith(ext) for ext in BINARY_EXT):
        return None
    return rel


def fetch(ref: RepoRef, dest: Path) -> dict:
    """Stream the tarball into `dest`. Returns {commit_sha, files, bytes}."""
    url = f"https://codeload.github.com/{ref.owner}/{ref.name}/tar.gz/{ref.ref}"
    if dest.exists():
        shutil.rmtree(dest, ignore_errors=True)
    dest.mkdir(parents=True)
    max_bytes = settings.max_repo_mb * 1024 * 1024
    files = written = 0
    sha = ""
    with httpx.stream("GET", url, headers={"User-Agent": "defuse-scanner"}, timeout=httpx.Timeout(30, read=120),
                      follow_redirects=True) as resp:
        if resp.status_code == 404:
            raise RepoError(f"Couldn't find {ref.full_name} on GitHub. Is it public, and is the name right?")
        if resp.status_code != 200:
            raise RepoError(f"GitHub returned {resp.status_code} for {ref.full_name}. Try again in a minute.")

        class _Reader:
            """File-like wrapper that enforces the compressed size cap while streaming."""

            def __init__(self, it):
                self.it, self.buf, self.total = it, b"", 0
                self.deadline = time.monotonic() + 240

            def read(self, n=-1):
                while n < 0 or len(self.buf) < n:
                    try:
                        chunk = next(self.it)
                    except StopIteration:
                        break
                    self.total += len(chunk)
                    if time.monotonic() > self.deadline:
                        raise RepoError(f"Downloading {ref.full_name} from GitHub took too long. Very large repos are skipped for now.")
                    if self.total > max_bytes:
                        raise RepoError(f"{ref.full_name} is larger than {settings.max_repo_mb} MB; Driftwatch skips very large repos for now.")
                    self.buf += chunk
                if n < 0:
                    out, self.buf = self.buf, b""
                else:
                    out, self.buf = self.buf[:n], self.buf[n:]
                return out

        reader = _Reader(resp.iter_bytes(65536))
        with tarfile.open(fileobj=reader, mode="r|gz") as tf:
            for member in tf:
                if not sha:
                    sha = (tf.pax_headers or {}).get("comment", "") or sha
                if not member.isreg() or member.size > MAX_FILE_BYTES:
                    continue
                rel = _safe_rel(member.name)
                if not rel:
                    continue
                fh = tf.extractfile(member)
                if fh is None:
                    continue
                data = fh.read()
                if b"\x00" in data[:4096]:
                    continue  # binary
                target = dest / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
                files += 1
                written += len(data)
                if files >= settings.max_files:
                    break
    if files == 0:
        raise RepoError(f"{ref.full_name} has no readable source files.")
    return {"commit_sha": sha, "files": files, "bytes": written}


def iter_files(root: Path):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            p = Path(dirpath) / fn
            yield p, str(p.relative_to(root))


def cleanup(dest: Path) -> None:
    shutil.rmtree(dest, ignore_errors=True)

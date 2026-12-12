"""Reachability: does this repo's own code import the vulnerable package, and call the vulnerable function?

Deliberately simple and explainable (text search, not a call graph): every verdict comes with the file
and line that justify it, so a developer can check it in seconds.
"""

import re
from dataclasses import dataclass, field
from pathlib import Path

from app.scanner.paths import CODE_EXT, path_scope

PY_IMPORT_NAMES = {
    "pyyaml": ["yaml"], "pillow": ["PIL"], "beautifulsoup4": ["bs4"], "scikit-learn": ["sklearn"], "opencv-python": ["cv2"],
    "opencv-python-headless": ["cv2"], "python-dateutil": ["dateutil"], "pyjwt": ["jwt"], "python-jose": ["jose"],
    "protobuf": ["google.protobuf"], "pycryptodome": ["Crypto"], "pycryptodomex": ["Cryptodome"], "msgpack-python": ["msgpack"],
    "python-multipart": ["multipart"], "pymupdf": ["fitz"], "attrs": ["attr", "attrs"], "markupsafe": ["markupsafe"],
    "jinja2": ["jinja2"], "werkzeug": ["werkzeug"], "setuptools": ["setuptools", "pkg_resources"], "pyopenssl": ["OpenSSL"],
    "gitpython": ["git"], "python-docx": ["docx"], "faiss-cpu": ["faiss"], "llama-index": ["llama_index"],
    "langchain-community": ["langchain_community"], "langchain-core": ["langchain_core"], "google-cloud-aiplatform": ["vertexai", "google.cloud.aiplatform"],
}

ECO_EXT = {
    "npm": (".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro"),
    "PyPI": (".py",),
    "Go": (".go",),
    "crates.io": (".rs",),
    "RubyGems": (".rb",),
    "Packagist": (".php",),
}


@dataclass
class Usage:
    imported: bool = False
    import_locations: list[dict] = field(default_factory=list)
    symbol_locations: list[dict] = field(default_factory=list)


def import_patterns(ecosystem: str, name: str) -> list[re.Pattern]:
    if ecosystem == "npm":
        n = re.escape(name)
        return [re.compile(r"""(?:require\(|import\(|from\s+|import\s+)\s*['"]%s(?:/[^'"]*)?['"]""" % n)]
    if ecosystem == "PyPI":
        mods = PY_IMPORT_NAMES.get(name.lower(), [name.replace("-", "_")])
        alts = "|".join(re.escape(m) for m in mods)
        return [re.compile(r"^\s*(?:from\s+(?:%s)(?:\.|\s)|import\s+(?:[\w.]+\s*,\s*)*(?:%s)\b)" % (alts, alts), re.M | re.I)]
    if ecosystem == "Go":
        return [re.compile(r'"%s(?:/[^"]*)?"' % re.escape(name))]
    if ecosystem == "crates.io":
        c = re.escape(name.replace("-", "_"))
        return [re.compile(r"\b(?:use\s+|extern\s+crate\s+)%s\b|\b%s::" % (c, c))]
    if ecosystem == "RubyGems":
        return [re.compile(r"""require\s*\(?\s*['"]%s(?:/[^'"]*)?['"]""" % re.escape(name))]
    return []


def symbol_patterns(symbols: list[str]) -> list[tuple[str, re.Pattern]]:
    pats = []
    for s in symbols:
        s = s.strip().strip("`").strip()
        if not s:
            continue
        leaf = re.split(r"[.#:/]|::", s.rstrip("()"))[-1]
        if len(leaf) < 3 or not re.match(r"^[A-Za-z_$][\w$]*$", leaf):
            continue
        pats.append((s, re.compile(r"(?:\.|\b)%s\s*\(" % re.escape(leaf)) if leaf[0].islower() or leaf.startswith("_")
                     else re.compile(r"\b%s\b" % re.escape(leaf))))
    return pats


class CodeIndex:
    """Lazily reads prod source files once per ecosystem extension set."""

    def __init__(self, root: Path, files: list[str], scopes: tuple[str, ...] = ("prod",)):
        self.root = root
        self.files = [f for f in files if f.lower().endswith(CODE_EXT) and path_scope(f) in scopes]
        self._text: dict[str, str] = {}

    def text(self, rel: str) -> str:
        if rel not in self._text:
            try:
                self._text[rel] = (self.root / rel).read_text(errors="ignore")
            except OSError:
                self._text[rel] = ""
        return self._text[rel]

    def files_for(self, ecosystem: str) -> list[str]:
        exts = ECO_EXT.get(ecosystem, ())
        return [f for f in self.files if f.lower().endswith(exts)]


def usage_of(index: CodeIndex, ecosystem: str, name: str, symbols: list[str]) -> Usage:
    u = Usage()
    ipats = import_patterns(ecosystem, name)
    if not ipats:
        return u
    spats = symbol_patterns(symbols)
    for rel in index.files_for(ecosystem):
        text = index.text(rel)
        if name.split("/")[-1].replace("-", "_")[:4].lower() not in text.lower().replace("-", "_") and ecosystem != "PyPI":
            continue
        hit = None
        for p in ipats:
            hit = p.search(text)
            if hit:
                break
        if not hit:
            continue
        u.imported = True
        line_no = text.count("\n", 0, hit.start()) + 1
        if len(u.import_locations) < 5:
            u.import_locations.append({"path": rel, "line": line_no, "code": text.splitlines()[line_no - 1].strip()[:200]})
        if spats and len(u.symbol_locations) < 8:
            for i, line in enumerate(text.splitlines(), 1):
                if len(line) > 800:
                    continue
                for sym, sp in spats:
                    if sp.search(line):
                        u.symbol_locations.append({"path": rel, "line": i, "code": line.strip()[:200], "symbol": sym})
                        break
                if len(u.symbol_locations) >= 8:
                    break
    return u

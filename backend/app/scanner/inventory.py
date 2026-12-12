"""Dependency inventory from lockfiles/manifests. Pure parsing — nothing is installed or executed.

Ecosystem names follow OSV (npm, PyPI, Go, crates.io, RubyGems, Packagist).
"""

import json
import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from app.scanner.paths import path_scope


@dataclass
class Package:
    ecosystem: str
    name: str
    version: str
    dev: bool = False
    direct: bool = False
    manifests: list[str] = field(default_factory=list)
    scope: str = "prod"  # prod | test | example (from where the manifest lives)

    @property
    def key(self) -> tuple[str, str, str]:
        return (self.ecosystem, self.name.lower() if self.ecosystem == "PyPI" else self.name, self.version)


LOCKFILES = {"package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "uv.lock",
             "Pipfile.lock", "go.mod", "Cargo.lock", "Gemfile.lock", "composer.lock"}
REQ_RE = re.compile(r"^(?:requirements|constraints)[\w.-]*\.(?:txt|in)$|^requirements/.*\.txt$", re.I)

VERSION_OK = re.compile(r"^v?\d+(\.\d+)*([.+-][0-9A-Za-z.+-]+)?$")


def _norm_py(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _clean_ver(v: str) -> str:
    v = (v or "").strip().strip('"').strip("'")
    return v[1:] if v.startswith("v") and re.match(r"^v\d", v) else v


# ---------------------------------------------------------------- npm


def parse_package_lock(text: str) -> list[tuple[str, str, bool]]:
    data = json.loads(text)
    out = []
    pkgs = data.get("packages")
    if isinstance(pkgs, dict) and pkgs:
        for path, meta in pkgs.items():
            if not path or "node_modules/" not in path or not isinstance(meta, dict):
                continue
            name = meta.get("name") or path.rsplit("node_modules/", 1)[1]
            ver = meta.get("version")
            if ver and not meta.get("link"):
                out.append((name, ver, bool(meta.get("dev"))))
        return out

    def walk(deps: dict):
        for name, meta in (deps or {}).items():
            if isinstance(meta, dict) and meta.get("version"):
                out.append((name, meta["version"], bool(meta.get("dev"))))
                walk(meta.get("dependencies") or {})

    walk(data.get("dependencies") or {})
    return out


YARN_V1_HEAD = re.compile(r'^"?((?:@[^@/"\s]+/)?[^@"\s,]+)@')
YARN_VERSION = re.compile(r'^\s+version:?\s+"?([^"\s]+)"?')


def parse_yarn_lock(text: str) -> list[tuple[str, str, bool]]:
    out, name = [], None
    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        if not line.startswith(" "):
            m = YARN_V1_HEAD.match(line.strip())
            name = m.group(1) if m else None
            if line.strip().startswith('"__metadata'):
                name = None
            continue
        if name:
            mv = YARN_VERSION.match(line)
            if mv:
                v = mv.group(1)
                if "@workspace" not in line and not v.startswith("0.0.0-use.local"):
                    out.append((name, v, False))
                name = None
    return out


PNPM_KEY = re.compile(r"^  '?/?((?:@[^@/\s']+/)?[^@\s'(/]+)[@/]([0-9][^:'()\s]*)")


def parse_pnpm_lock(text: str) -> list[tuple[str, str, bool]]:
    out, in_pkgs = [], False
    for line in text.splitlines():
        if re.match(r"^(packages|snapshots):\s*$", line):
            in_pkgs = line.startswith("packages")
            continue
        if line and not line.startswith(" "):
            in_pkgs = False
        if in_pkgs:
            m = PNPM_KEY.match(line)
            if m:
                out.append((m.group(1), m.group(2), False))
    return out


# ---------------------------------------------------------------- python


REQ_LINE = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*===?\s*([0-9][^\s;#,]*)")


def parse_requirements(text: str) -> list[tuple[str, str, bool]]:
    out = []
    for line in text.splitlines():
        m = REQ_LINE.match(line)
        if m:
            out.append((_norm_py(m.group(1)), m.group(2), False))
    return out


def parse_toml_lock(text: str) -> list[tuple[str, str, bool]]:
    data = tomllib.loads(text)
    out = []
    for p in data.get("package") or []:
        if p.get("name") and p.get("version"):
            src = p.get("source") or {}
            if isinstance(src, dict) and (src.get("editable") or src.get("virtual") or src.get("directory")):
                continue
            dev = p.get("category") == "dev"
            out.append((p["name"], str(p["version"]), dev))
    return out


def parse_pipfile_lock(text: str) -> list[tuple[str, str, bool]]:
    data = json.loads(text)
    out = []
    for section, dev in (("default", False), ("develop", True)):
        for name, meta in (data.get(section) or {}).items():
            v = (meta or {}).get("version", "")
            if v.startswith("=="):
                out.append((_norm_py(name), v[2:], dev))
    return out


# ---------------------------------------------------------------- go / rust / ruby / php


GO_REQ = re.compile(r"^\s*(?:require\s+)?([a-zA-Z0-9._~/-]+\.[a-zA-Z0-9._~/-]+)\s+(v[0-9][^\s]*)")


def parse_go_mod(text: str) -> list[tuple[str, str, bool]]:
    out = []
    for line in text.splitlines():
        line = line.split("//")[0]
        if line.strip().startswith(("module", "go ", "toolchain", "replace", "exclude", "retract")):
            continue
        m = GO_REQ.match(line)
        if m:
            out.append((m.group(1), m.group(2), False))
    return out


GEM_SPEC = re.compile(r"^    ([A-Za-z0-9._-]+) \(([0-9][^)\s-]*)(?:-[^)]+)?\)$")


def parse_gemfile_lock(text: str) -> list[tuple[str, str, bool]]:
    out, in_specs = [], False
    for line in text.splitlines():
        if line.strip() == "specs:":
            in_specs = True
            continue
        if line and not line.startswith(" "):
            in_specs = False
        if in_specs:
            m = GEM_SPEC.match(line)
            if m:
                out.append((m.group(1), m.group(2), False))
    return out


def parse_composer_lock(text: str) -> list[tuple[str, str, bool]]:
    data = json.loads(text)
    out = []
    for section, dev in (("packages", False), ("packages-dev", True)):
        for p in data.get(section) or []:
            if p.get("name") and p.get("version"):
                out.append((p["name"], _clean_ver(p["version"]), dev))
    return out


PARSERS = {
    "package-lock.json": ("npm", parse_package_lock),
    "npm-shrinkwrap.json": ("npm", parse_package_lock),
    "yarn.lock": ("npm", parse_yarn_lock),
    "pnpm-lock.yaml": ("npm", parse_pnpm_lock),
    "poetry.lock": ("PyPI", parse_toml_lock),
    "uv.lock": ("PyPI", parse_toml_lock),
    "Pipfile.lock": ("PyPI", parse_pipfile_lock),
    "go.mod": ("Go", parse_go_mod),
    "Cargo.lock": ("crates.io", parse_toml_lock),
    "Gemfile.lock": ("RubyGems", parse_gemfile_lock),
    "composer.lock": ("Packagist", parse_composer_lock),
}


def _direct_npm(root: Path, lock_rel: str) -> tuple[set[str], set[str]]:
    pj = (root / lock_rel).parent / "package.json"
    try:
        data = json.loads(pj.read_text(errors="ignore"))
    except Exception:
        return set(), set()
    prod = set((data.get("dependencies") or {}).keys()) | set((data.get("peerDependencies") or {}).keys()) | \
        set((data.get("optionalDependencies") or {}).keys())
    dev = set((data.get("devDependencies") or {}).keys())
    return prod, dev


def build_inventory(root: Path, files: list[str]) -> tuple[list[Package], list[dict]]:
    """Returns (packages, manifests) where manifests = [{path, ecosystem, packages, error?}]."""
    pkgs: dict[tuple, Package] = {}
    manifests: list[dict] = []
    for rel in files:
        base = rel.rsplit("/", 1)[-1]
        eco_parser = PARSERS.get(base)
        if not eco_parser and (REQ_RE.match(base) or re.search(r"(^|/)requirements/[^/]+\.(txt|in)$", rel, re.I)):
            eco_parser = ("PyPI", parse_requirements)
        if not eco_parser:
            continue
        eco, parser = eco_parser
        try:
            entries = parser((root / rel).read_text(errors="ignore"))
        except Exception as exc:
            manifests.append({"path": rel, "ecosystem": eco, "packages": 0, "error": str(exc)[:200]})
            continue
        direct_prod, direct_dev = _direct_npm(root, rel) if eco == "npm" else (set(), set())
        scope = path_scope(rel)
        count = 0
        for name, ver, dev in entries:
            ver = _clean_ver(ver)
            if not name or not VERSION_OK.match(ver):
                continue
            if eco == "PyPI":
                name = _norm_py(name)
            is_dev = dev or (name in direct_dev and name not in direct_prod)
            direct = name in direct_prod or name in direct_dev or base.endswith((".txt", ".in")) or eco == "Go"
            p = Package(eco, name, ver, dev=is_dev, direct=direct, manifests=[rel], scope=scope)
            existing = pkgs.get(p.key)
            if existing:
                existing.dev = existing.dev and p.dev
                existing.direct = existing.direct or p.direct
                if rel not in existing.manifests:
                    existing.manifests.append(rel)
                if existing.scope != "prod" and scope == "prod":
                    existing.scope = "prod"
            else:
                pkgs[p.key] = p
            count += 1
        manifests.append({"path": rel, "ecosystem": eco, "packages": count})
    return list(pkgs.values()), manifests

"""'Will break' scanner: find retiring model IDs, runtimes and CI actions hard-coded in a repo.

Precision rules (learned from scanning 99 popular repos):
- only quoted string literals count for model IDs (so `gpt-4` never matches `gpt-4o`, prose never matches);
- comments and docs are ignored; tests/examples are reported separately;
- a hit is "hardcoded" when the line assigns/defaults/passes the value, otherwise it is "mentioned";
- the same ID can retire on different dates per platform (Gemini API vs Vertex AI) — the file decides which.
"""

import hashlib
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

from app.scanner.paths import is_comment, is_scannable, path_scope

STRONG = re.compile(
    r"""(model\w*|engine|deployment|default\w*|runtime|llm\w*|name)['"]?\s*(?::\s*\w+\s*)?[:=]\s*['"`]"""
    r"""|(\|\||\?\?|\bor\b)\s*['"`]|_MODEL\w*\s*=\s*['"`]|\.get\([^)]*,\s*['"`]|\bdefault\s*[:=(]\s*['"`]"""
    r"""|\(\s*(model|engine)\s*=\s*['"`]|\bmodel\s*:\s*['"`]|--model[= ]['"`]?""",
    re.I,
)
# language runtimes: Docker images (FROM / image:), CI setup actions, version files
IMAGE_RE = re.compile(r"""(?:^\s*FROM\s+(?:--platform=\S+\s+)?|\bimage:\s*['"]?)(?:[\w.-]+/)*(node|python):v?(\d+(?:\.\d+)?)(?:[.\-@\s'"]|$)""", re.I)
SETUP_RE = re.compile(r"""\b(node|python)-version:\s*['"]?v?(\d+(?:\.\d+)?)(?:\.x)?['"]?\s*(?:#.*)?$""")
LANG_FILE_RE = re.compile(r"^v?(\d+)(?:\.[\dx]+)*\s*$")
CATALOG_MIN_IDS = 8  # a file naming this many distinct retired models is a catalog/registry
VERTEX_HINT = re.compile(r"vertex|aiplatform|VertexAI|vertexai|googleapis\.com/v1/projects", re.I)
GEMINI_HINT = re.compile(r"generativelanguage|google\.genai|google-genai|@google/genai|GoogleGenerativeAI|genai\.|gemini", re.I)
AZURE_HINT = re.compile(r"azure", re.I)


@dataclass
class Hit:
    path: str
    line: int
    code: str
    strength: str  # hardcoded | mentioned
    scope: str  # prod | test | example


@dataclass
class BreakFinding:
    dep: dict
    hits: list[Hit] = field(default_factory=list)

    @property
    def best_scope(self) -> str:
        order = {"prod": 0, "example": 1, "test": 2}
        return min((h.scope for h in self.hits), key=lambda s: order.get(s, 3))

    @property
    def hardcoded(self) -> bool:
        return any(h.strength == "hardcoded" and h.scope == "prod" for h in self.hits)


def _cdk_name(runtime: str) -> str | None:
    """python3.8 -> PYTHON_3_8, nodejs18.x -> NODEJS_18_X, java11 -> JAVA_11"""
    m = re.fullmatch(r"(python|nodejs|java|ruby|dotnet|go)(\d+)(?:\.(\d+|x))?(?:\.(al2023|al2))?", runtime)
    if not m:
        return None
    parts = [m.group(1).upper(), m.group(2)]
    if m.group(3):
        parts.append(m.group(3).upper())
    name = "_".join(parts)
    if m.group(4):
        name += "_" + m.group(4).upper()
    return name


def state_of(dep: dict, today: date, horizon_days: int) -> str | None:
    """exploded | rerouted | unsupported | ticking | deprecated | None (too far out to matter yet)."""
    when = dep.get("shutdown_on")
    if isinstance(when, str) and when:
        when = date.fromisoformat(when)
    if when:
        if when <= today:
            return {"reroute": "rerouted", "unsupported": "unsupported"}.get(dep.get("behavior") or "", "exploded")
        horizon = min(horizon_days, 180) if dep.get("kind") == "language" else horizon_days
        if (when - today).days <= horizon:
            return "ticking"
        return None
    if dep.get("status") == "shut_down":
        return "exploded"
    return "deprecated" if dep.get("status") == "deprecated" else None


class Matcher:
    def __init__(self, deps: list[dict], today: date, horizon_days: int = 365):
        self.today = today
        self.horizon = horizon_days
        self.by_ident: dict[str, list[dict]] = defaultdict(list)
        self.runtime_deps: list[dict] = []
        self.regex_deps: list[tuple[re.Pattern, dict]] = []
        self.lang: dict[str, dict[str, dict]] = defaultdict(dict)  # platform -> cycle -> dep
        for d in deps:
            if not state_of(d, today, horizon_days):
                continue
            if d.get("match_regex"):
                try:
                    self.regex_deps.append((re.compile(d["match_regex"]), d))
                except re.error:
                    pass
            elif d["kind"] == "runtime":
                self.runtime_deps.append(d)
            elif d["kind"] == "language":
                self.lang[d["platform"]][d["identifier"]] = d
            else:
                ident = d["identifier"].strip()
                word_like = not any(ch.isdigit() for ch in ident) and not any(sep in ident for sep in "-/.:")
                if len(ident) >= 5 and " " not in ident and not word_like:
                    self.by_ident[ident].append(d)
        idents = sorted(self.by_ident, key=len, reverse=True)
        self.model_re = re.compile(r"""["'`](%s)["'`]""" % "|".join(re.escape(i) for i in idents)) if idents else None
        rt = {d["identifier"]: d for d in self.runtime_deps}
        self.runtime_by_name = {k.lower(): v for k, v in rt.items()}
        cdk = {}
        for ident, d in rt.items():
            c = _cdk_name(ident)
            if c:
                cdk[c] = d
        self.cdk_by_name = cdk
        if rt:
            alts = "|".join(re.escape(i) for i in sorted(rt, key=len, reverse=True))
            self.runtime_re = re.compile(r"""(?i)\bruntime['"]?\s*[:=]\s*['"]?(%s)\b(?![.\w])""" % alts)
        else:
            self.runtime_re = None
        self.cdk_re = re.compile(r"Runtime\.(%s)\b" % "|".join(sorted(cdk, key=len, reverse=True))) if cdk else None

    def _pick_platform(self, cands: list[dict], context: str) -> dict | None:
        if len(cands) == 1:
            d = cands[0]
            if d["platform"] == "vertex-ai" and not VERTEX_HINT.search(context):
                return None  # a Vertex-only retirement doesn't apply to code calling the Gemini API
            return d
        by_platform = {d["platform"]: d for d in cands}
        if "vertex-ai" in by_platform and VERTEX_HINT.search(context):
            return by_platform["vertex-ai"]
        for p in ("gemini-api", "openai", "anthropic"):
            if p in by_platform:
                return by_platform[p]
        return cands[0]

    def scan_file(self, rel: str, text: str, out: dict[tuple, BreakFinding]) -> None:
        scope = path_scope(rel)
        if scope == "docs":
            return
        local: dict[tuple, BreakFinding] = {}
        self._scan_lines(rel, text, scope, local)
        model_keys = {k for k, f in local.items() if f.dep.get("kind") == "model"}
        catalog = len(model_keys) >= CATALOG_MIN_IDS
        for key, f in local.items():
            for h in f.hits:
                if catalog and key in model_keys:
                    h.strength = "catalog"  # a model list/registry, not code that calls the API
                self._add(out, f.dep, h)

    def _lang_hit(self, platform: str, version: str, rel: str, i: int, line: str, scope: str, out: dict) -> None:
        parts = version.lstrip("v").split(".")
        cycle = parts[0] if platform == "nodejs" else ".".join(parts[:2])
        d = self.lang.get(platform, {}).get(cycle)
        if d:
            self._add(out, d, Hit(rel, i, line.strip()[:220], "hardcoded", scope))

    def _scan_versions(self, rel: str, text: str, scope: str, out: dict) -> None:
        name = rel.rsplit("/", 1)[-1].lower()
        if name in (".nvmrc", ".node-version") and self.lang.get("nodejs"):
            m = LANG_FILE_RE.match(text.strip())
            if m:
                self._lang_hit("nodejs", m.group(1), rel, 1, text.strip(), scope, out)
            return
        if name in (".python-version", "runtime.txt") and self.lang.get("python"):
            m = re.match(r"^(?:python-)?(3\.\d+)(?:\.\d+)?\s*$", text.strip())
            if m:
                self._lang_hit("python", m.group(1), rel, 1, text.strip(), scope, out)
            return
        is_docker = name.startswith("dockerfile") or name.endswith(".dockerfile") or name.endswith((".yml", ".yaml"))
        if not is_docker:
            return
        for i, line in enumerate(text.splitlines(), 1):
            if len(line) > 500 or is_comment(line):
                continue
            for m in IMAGE_RE.finditer(line):
                platform = "nodejs" if m.group(1) == "node" else "python"
                self._lang_hit(platform, m.group(2), rel, i, line, scope, out)
            m = SETUP_RE.search(line)
            if m:
                self._lang_hit("nodejs" if m.group(1) == "node" else "python", m.group(2), rel, i, line, scope, out)

    def _scan_lines(self, rel: str, text: str, scope: str, out: dict) -> None:
        if self.lang:
            self._scan_versions(rel, text, scope, out)
        is_workflow = rel.startswith(".github/workflows/") and rel.endswith((".yml", ".yaml"))
        file_ctx_vertex = bool(VERTEX_HINT.search(text))
        text_low = text.lower()
        lines = text.splitlines()
        for i, line in enumerate(lines, 1):
            if len(line) > 1500 or is_comment(line):
                continue
            if is_workflow:
                for rx, d in self.regex_deps:
                    if rx.search(line):
                        self._add(out, d, Hit(rel, i, line.strip()[:220], "hardcoded", scope))
            if self.model_re and ('"' in line or "'" in line or "`" in line):
                for m in self.model_re.finditer(line):
                    ident = m.group(1)
                    ctx = line + (" vertex" if file_ctx_vertex else "")
                    d = self._pick_platform(self.by_ident[ident], ctx)
                    if not d:
                        continue
                    if not any(ch.isdigit() for ch in ident) and d["vendor"].lower() not in text_low:
                        continue  # word-like IDs (e.g. Cohere's "command") only count in files that use that vendor
                    if "placeholder" in line.lower():
                        continue
                    strength = "hardcoded" if STRONG.search(line) else "mentioned"
                    self._add(out, d, Hit(rel, i, line.strip()[:220], strength, scope))
            if self.runtime_re and "untime" in line:
                for m in self.runtime_re.finditer(line):
                    d = self.runtime_by_name.get(m.group(1).lower())
                    if not d:
                        continue
                    self._add(out, d, Hit(rel, i, line.strip()[:220], "hardcoded", scope))
            if self.cdk_re and "Runtime." in line:
                for m in self.cdk_re.finditer(line):
                    d = self.cdk_by_name[m.group(1)]
                    self._add(out, d, Hit(rel, i, line.strip()[:220], "hardcoded", scope))

    @staticmethod
    def _add(out: dict, d: dict, hit: Hit) -> None:
        key = (d["platform"], d["identifier"])
        f = out.get(key)
        if not f:
            f = out[key] = BreakFinding(dep=d)
        if len(f.hits) < 40 and not any(h.path == hit.path and h.line == hit.line for h in f.hits):
            f.hits.append(hit)


def scan_tree(root: Path, files: list[str], matcher: Matcher) -> list[BreakFinding]:
    out: dict[tuple, BreakFinding] = {}
    for rel in files:
        if not is_scannable(rel):
            continue
        try:
            text = (root / rel).read_text(errors="ignore")
        except OSError:
            continue
        matcher.scan_file(rel, text, out)
    return list(out.values())


def severity_of(state: str, scope: str, hardcoded: bool, days_left: int | None) -> str:
    if scope != "prod":
        return "low"
    if state == "exploded":
        return "critical" if hardcoded else "high"
    if state in ("rerouted", "unsupported"):
        return "high" if hardcoded else "medium"
    if state == "ticking":
        if days_left is not None and days_left <= 90:
            return "high" if hardcoded else "medium"
        return "medium" if hardcoded else "low"
    return "low"


def fingerprint(*parts: str) -> str:
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:24]


ID_TOKEN = re.compile(r"[A-Za-z0-9][\w.:/-]*\w")


def live_replacement(replacement: str, info: dict[str, tuple[date | None, str]], today: date,
                     skip: set[str] | None = None) -> tuple[str, list[str]]:
    """Follow a vendor's replacement chain until an option that is still available.

    info maps identifier -> (shutdown date, vendor replacement) for one platform.
    Returns (first live option or "", retired hops followed)."""
    current, seen, hops = replacement or "", set(skip or ()), []
    for _ in range(6):
        tokens = [t for t in ID_TOKEN.findall(current) if any(ch.isdigit() for ch in t) and any(c in t for c in "-/.")]
        live = next((t for t in tokens if t not in info or not info[t][0] or info[t][0] > today), None)
        if live:
            return live, hops
        hop = next((t for t in tokens if t in info and t not in seen), None)
        if not hop:
            break
        seen.add(hop)
        hops.append(hop)
        current = info[hop][1] or ""
    return "", hops

"""Contract checks: does each LLM call send something its model rejects, ignores, or answers differently?

For every call to an LLM SDK (OpenAI, Anthropic, Gemini, LangChain chat models, Vercel AI SDK) in Python or TypeScript we
find the call's extent, the model it targets and the parameters it sends, then match them against verified vendor rules.

Precision first: the model must be a literal in the call (or a same-file constant that resolves to one), parameters are
only counted inside the call, and comment lines are ignored.
"""

import re
from dataclasses import dataclass, field

from app.scanner.paths import is_comment, path_scope

CALL_RE = re.compile(
    r"(?P<api>chat\.completions\.create|responses\.create|beta\.messages\.create|messages\.create|messages\.stream|"
    r"generate_content_async|generate_content|generateContentStream|generateContent|"
    r"ChatOpenAI|AzureChatOpenAI|ChatAnthropic|ChatGoogleGenerativeAI|ChatVertexAI|"
    r"generateText|streamText|generateObject|streamObject)\s*\("
)
MODEL_LITERAL = re.compile(r"""["'`]((?:gpt-[\w.\-]+|o[134](?:-[\w.\-]+)?|claude-[\w.\-]+|gemini-[\w.\-]+|chatgpt-[\w.\-]+))["'`]""")
MODEL_VAR = re.compile(r"""\bmodel(?:_name|Name|_id|Id)?\s*[:=]\s*([A-Za-z_][\w.]*)\s*[,)\n}]""")
CODE_EXT = (".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")
CAMEL = {"top_p": "topP", "top_k": "topK", "max_tokens": "maxTokens", "candidate_count": "candidateCount",
         "thinking_budget": "thinkingBudget", "tool_choice": "toolChoice"}


# Raw HTTP: a JSON payload posted to an OpenAI-compatible /chat/completions endpoint.
RAW_ENDPOINT = re.compile(r"""["'`][^"'`\n]*/chat/completions""")
RAW_KEY_QUOTED = re.compile(r"""(["'])max_tokens\1\s*:""")
RAW_KEY_JS = re.compile(r"""(?<![\w."'])max_tokens\s*:\s*(?!number\b|string\b|undefined\b|null\b|int\b)[\w(]""")
RAW_API = "http /chat/completions"
OPENAI_IMPORT = re.compile(r"""^\s*(from\s+openai\b|import\s+openai\b|import\s+.*\bfrom\s+["']openai["']|.*require\(["']openai["']\))""", re.M)
OTHER_SDK_IMPORT = re.compile(r"""^\s*(from|import)\s+(groq|huggingface_hub|mistralai|together|cerebras|fireworks|cohere)\b|from\s+["'](groq-sdk|@huggingface/inference|together-ai|@mistralai)""", re.M)
NOT_OPENAI = re.compile(r"claude|anthropic|/v1/messages|messages\.(create|stream)|x-api-key", re.I)

VENDOR_BY_API = {
    RAW_API: "openai",
    "chat.completions.create": "openai", "responses.create": "openai",
    "messages.create": "anthropic", "beta.messages.create": "anthropic", "messages.stream": "anthropic",
}


@dataclass
class CallSite:
    path: str
    line: int
    api: str
    model: str  # "" when the model comes from config/arguments (dynamic)
    text: str  # the call's source text
    start_line: int
    params: dict[str, int] = field(default_factory=dict)  # param -> line


@dataclass
class ContractHit:
    rule: dict
    call: CallSite
    line: int
    code: str
    scope: str


def _call_extent(text: str, open_idx: int, limit: int = 8000) -> int:
    depth, i, quote = 0, open_idx, None
    end = min(len(text), open_idx + limit)
    while i < end:
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in "\"'`":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return end


def _resolve_constant(text: str, name: str) -> str | None:
    leaf = name.split(".")[-1]
    m = re.search(rf"""(?m)^\s*(?:export\s+)?(?:const\s+|let\s+|var\s+|self\.)?{re.escape(leaf)}\s*(?::\s*\w+\s*)?=\s*["'`]([^"'`]+)["'`]""", text)
    return m.group(1) if m else None


def find_calls(rel: str, text: str) -> list[CallSite]:
    if not rel.lower().endswith(CODE_EXT):
        return []
    calls = []
    for m in CALL_RE.finditer(text):
        start = m.start()
        line_start = text.rfind("\n", 0, start) + 1
        if is_comment(text[line_start:start + 1]):
            continue
        end = _call_extent(text, m.end() - 1)
        body = text[m.end() - 1:end]
        model = None
        lit = MODEL_LITERAL.search(body)
        if lit:
            model = lit.group(1)
        else:
            mv = MODEL_VAR.search(body)
            if mv:
                resolved = _resolve_constant(text, mv.group(1))
                if resolved and MODEL_LITERAL.fullmatch(f'"{resolved}"'):
                    model = resolved
        if not model and m.group("api") not in VENDOR_BY_API:
            continue
        start_line = text.count("\n", 0, start) + 1
        calls.append(CallSite(path=rel, line=start_line, api=m.group("api"), model=model or "", text=body, start_line=start_line))
    return calls


def _param_line(call: CallSite, param: str) -> int | None:
    names = [param] + ([CAMEL[param]] if param in CAMEL else [])
    for i, raw in enumerate(call.text.splitlines()):
        if is_comment(raw):
            continue
        for n in names:
            if re.search(rf"""(?<![\w.])["']?{re.escape(n)}["']?\s*[:=](?!=)""", raw):
                return call.start_line + i
    return None


def check_file(rel: str, text: str, rules: list[dict], sdk_versions: dict[tuple[str, str], str]) -> list[ContractHit]:
    scope = path_scope(rel)
    if scope == "docs":
        return []
    hits: list[ContractHit] = []
    calls = find_calls(rel, text)
    lines = text.splitlines()
    for call in calls:
        for rule in rules:
            if not call.model:
                hit = _dynamic_hit(call, rule, sdk_versions, rel, lines, scope)
                if hit:
                    hits.append(hit)
                continue
            if not re.match(rule["model_regex"], call.model):
                continue
            det = rule.get("detect") or {}
            if det.get("apis") and call.api not in det["apis"]:
                continue
            if rule["effect"] == "shape":
                continue  # file-level, below
            ln = _param_line(call, rule["param"])
            if not ln:
                continue
            if det.get("value_contains"):
                window = "\n".join(lines[ln - 1:ln + 3])
                if not any(v in window for v in det["value_contains"]):
                    continue
            if rule["effect"] == "sdk":
                sdk = det.get("sdk") or {}
                ver = sdk_versions.get((sdk.get("ecosystem"), sdk.get("package")))
                if not rel.endswith(".py") or ver is None:
                    continue
                rule = dict(rule, _sdk_version=ver, _sdk_active=_ver_ge(ver, sdk.get("min_version", "0")))
            hits.append(ContractHit(rule=rule, call=call, line=ln, code=lines[ln - 1].strip()[:220], scope=scope))
    hits.extend(_raw_http_hits(rel, text, lines, rules, scope, hits))
    # response-shape rules: the pattern must appear in a file that calls a matching model
    for rule in rules:
        if rule["effect"] != "shape":
            continue
        if not any(re.match(rule["model_regex"], c.model) for c in calls):
            continue
        pat = re.compile((rule.get("detect") or {}).get("pattern", "$^"))
        for i, raw in enumerate(lines, 1):
            if pat.search(raw) and not is_comment(raw):
                call = next(c for c in calls if re.match(rule["model_regex"], c.model))
                hits.append(ContractHit(rule=rule, call=call, line=i, code=raw.strip()[:220], scope=scope))
                break
    return hits


def _dynamic_hit(call: CallSite, rule: dict, sdk_versions: dict, rel: str, lines: list[str], scope: str) -> ContractHit | None:
    """Calls whose model comes from config: only rules that hold whatever model is chosen, or the well-documented
    reasoning-model rename. Kept deliberately narrow for precision."""
    vendor = VENDOR_BY_API.get(call.api)
    if not vendor or rule["platform"] != vendor:
        return None
    if rule["effect"] == "sdk":
        sdk = (rule.get("detect") or {}).get("sdk") or {}
        ver = sdk_versions.get((sdk.get("ecosystem"), sdk.get("package")))
        if not rel.endswith(".py") or ver is None:
            return None
        ln = _param_line(call, rule["param"])
        if not ln:
            return None
        r = dict(rule, _sdk_version=ver, _sdk_active=_ver_ge(ver, sdk.get("min_version", "0")))
        return ContractHit(rule=r, call=call, line=ln, code=lines[ln - 1].strip()[:220], scope=scope)
    if rule["key"] == "openai.reasoning.max_tokens" and call.api == "chat.completions.create":
        src = "\n".join(lines)
        if "max_completion_tokens" in src:
            return None  # the file already chooses the parameter per model
        if not OPENAI_IMPORT.search(src) or OTHER_SDK_IMPORT.search(src):
            return None  # chat.completions.create on a Groq/HF/etc. client, or a client we can't attribute
        ln = _param_line(call, "max_tokens")
        if not ln:
            return None
        r = dict(rule, effect="conditional", _models="reasoning models (o-series, GPT-5 and later)")
        return ContractHit(rule=r, call=call, line=ln, code=lines[ln - 1].strip()[:220], scope=scope)
    return None


def _raw_http_hits(rel: str, text: str, lines: list[str], rules: list[dict], scope: str, prior: list[ContractHit]) -> list[ContractHit]:
    """`max_tokens` in a payload posted to /chat/completions with httpx, requests or fetch. One hit per file."""
    rule = next((r for r in rules if r["key"] == "openai.reasoning.max_tokens"), None)
    if not rule or not rel.lower().endswith(CODE_EXT) or "max_completion_tokens" in text:
        return []
    if any(h.rule["key"] == rule["key"] for h in prior) or not RAW_ENDPOINT.search(text):
        return []
    js = not rel.endswith(".py")
    for i, raw in enumerate(lines, 1):
        if is_comment(raw):
            continue
        if re.match(r"\s*case\b", raw) or re.search(r"[=!]==?\s*[\"']max_tokens", raw):
            continue  # switch/match on a stop reason, not a payload
        km = RAW_KEY_QUOTED.search(raw) or (RAW_KEY_JS.search(raw) if js else None)
        if km:
            window = _payload_window(text, lines, i, km.start())
            if NOT_OPENAI.search(window):
                continue  # Anthropic payloads require max_tokens
            models = [m for m in MODEL_LITERAL.findall(window) if re.match(rule["model_regex"], m)]
            call = CallSite(path=rel, line=i, api=RAW_API, model=models[0] if models else "", text=raw, start_line=i)
            r = rule if models else dict(rule, effect="conditional", _models="reasoning models (o-series, GPT-5 and later)")
            return [ContractHit(rule=r, call=call, line=i, code=raw.strip()[:220], scope=scope)]
    return []


def _payload_window(text: str, lines: list[str], line_no: int, col: int) -> str:
    """The object/dict literal that holds this line, plus the two lines before it (assignment, URL, headers)."""
    pos = sum(len(x) + 1 for x in lines[:line_no - 1]) + col
    depth, j = 0, pos
    while j > 0 and pos - j < 4000:
        j -= 1
        ch = text[j]
        if ch == "}":
            depth += 1
        elif ch == "{":
            if depth == 0:
                break
            depth -= 1
    end = _call_extent(text, j, limit=4000)
    start = text.rfind("\n", 0, max(0, text.rfind("\n", 0, j))) + 1
    return text[start:end]


def _ver_ge(v: str, minimum: str) -> bool:
    def key(x):
        return [int(p) if p.isdigit() else 0 for p in re.split(r"[.+-]", x)[:3]]
    try:
        return key(v) >= key(minimum)
    except ValueError:
        return False

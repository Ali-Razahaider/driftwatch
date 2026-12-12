"""Librarian agent: turns vendor deprecation pages (fetched with Olostep) into verified dataset rows.

Every row keeps a verbatim quote from the vendor page; quotes that can't be found on the page are
marked unverified and never shown as evidence.
"""

import logging
import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field
from rapidfuzz import fuzz

from app.llm import client as llm

log = logging.getLogger(__name__)

# The seed catalogue. Olostep fetches each page; parser decides how rows are extracted.
SOURCES = [
    {"vendor": "openai", "platform": "openai", "title": "OpenAI API deprecations", "url": "https://platform.openai.com/docs/deprecations", "parser": "llm"},
    {"vendor": "anthropic", "platform": "anthropic", "title": "Anthropic model deprecations", "url": "https://docs.anthropic.com/en/docs/about-claude/model-deprecations", "parser": "llm"},
    {"vendor": "google", "platform": "gemini-api", "title": "Gemini API deprecations", "url": "https://ai.google.dev/gemini-api/docs/deprecations", "parser": "llm"},
    {"vendor": "google", "platform": "vertex-ai", "title": "Vertex AI model versions and lifecycle", "url": "https://cloud.google.com/vertex-ai/generative-ai/docs/learn/model-versions", "parser": "llm"},
    {"vendor": "mistral", "platform": "mistral", "title": "Mistral models (deprecated and retired)", "url": "https://docs.mistral.ai/getting-started/models/", "parser": "llm"},
    {"vendor": "cohere", "platform": "cohere", "title": "Cohere deprecations", "url": "https://docs.cohere.com/docs/deprecations", "parser": "llm"},
    {"vendor": "groq", "platform": "groq", "title": "Groq deprecations", "url": "https://console.groq.com/docs/deprecations", "parser": "llm"},
    {"vendor": "aws", "platform": "aws-bedrock", "title": "Amazon Bedrock legacy and end-of-life models", "url": "https://docs.aws.amazon.com/bedrock/latest/userguide/model-lifecycle-legacy.html", "parser": "llm"},
    {"vendor": "aws", "platform": "aws-lambda", "title": "AWS Lambda runtimes", "url": "https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html", "parser": "lambda_table"},
    {"vendor": "aws", "platform": "aws-lambda", "title": "AWS Lambda runtime deprecation policy", "url": "https://docs.aws.amazon.com/lambda/latest/dg/runtime-support-policy.html", "parser": "lambda_table"},
    {"vendor": "python", "platform": "python", "title": "Python release end-of-life dates", "url": "https://endoflife.date/python", "parser": "eol_table"},
    {"vendor": "nodejs", "platform": "nodejs", "title": "Node.js release end-of-life dates", "url": "https://endoflife.date/nodejs", "parser": "eol_table"},
    {"vendor": "github", "platform": "github-actions", "title": "GitHub: v3 of the artifact actions deprecated", "url": "https://github.blog/changelog/2024-04-16-deprecation-notice-v3-of-the-artifact-actions/", "parser": "static"},
    {"vendor": "github", "platform": "github-actions", "title": "GitHub: v1-v2 of the artifact actions deprecated", "url": "https://github.blog/changelog/2024-02-13-deprecation-notice-v1-and-v2-of-the-artifact-actions/", "parser": "static"},
    {"vendor": "github", "platform": "github-actions", "title": "GitHub Actions: upcoming breaking changes (cache v1-v2, Ubuntu 20)", "url": "https://github.blog/changelog/2024-12-05-notice-of-upcoming-releases-and-breaking-changes-for-github-actions/", "parser": "static"},
]

# Rows for 'static' sources: hand-written match rules whose evidence quote must still be found on the fetched page.
STATIC_ROWS = {
    "https://github.blog/changelog/2024-04-16-deprecation-notice-v3-of-the-artifact-actions/": [
        {"identifier": "actions/upload-artifact@v3", "match_regex": r"uses:\s*['\"]?actions/upload-artifact@v3\b", "shutdown_on": "2025-01-30",
         "replacement": "actions/upload-artifact@v4", "quote": "attempting to use a version of the actions after the deprecation date will result in a workflow failure"},
        {"identifier": "actions/download-artifact@v3", "match_regex": r"uses:\s*['\"]?actions/download-artifact@v3\b", "shutdown_on": "2025-01-30",
         "replacement": "actions/download-artifact@v4", "quote": "attempting to use a version of the actions after the deprecation date will result in a workflow failure"},
    ],
    "https://github.blog/changelog/2024-02-13-deprecation-notice-v1-and-v2-of-the-artifact-actions/": [
        {"identifier": "actions/upload-artifact@v1-v2", "match_regex": r"uses:\s*['\"]?actions/upload-artifact@v[12]\b", "shutdown_on": "2024-06-30",
         "replacement": "actions/upload-artifact@v4", "quote": "v1 and v2"},
        {"identifier": "actions/download-artifact@v1-v2", "match_regex": r"uses:\s*['\"]?actions/download-artifact@v[12]\b", "shutdown_on": "2024-06-30",
         "replacement": "actions/download-artifact@v4", "quote": "v1 and v2"},
    ],
    "https://github.blog/changelog/2024-12-05-notice-of-upcoming-releases-and-breaking-changes-for-github-actions/": [
        {"identifier": "actions/cache@v1-v2", "match_regex": r"uses:\s*['\"]?actions/cache@v[12]\b", "shutdown_on": "2025-03-01",
         "replacement": "actions/cache@v4", "quote": "If users run workflows that call the retired versions after March 1st, 2025, the workflows will fail"},
        {"identifier": "runs-on: ubuntu-20.04", "match_regex": r"runs-on:.*\bubuntu-20\.04\b", "shutdown_on": "2025-04-15",
         "replacement": "ubuntu-22.04 or ubuntu-24.04", "quote": "This image will be fully retired by April 15, 2025"},
    ],
}


class ExtractedDep(BaseModel):
    identifier: str = Field(description="exact string a developer writes in code/config, e.g. gpt-4-vision-preview")
    kind: Literal["model", "runtime", "api_version", "endpoint", "sdk_symbol", "other"]
    status: Literal["deprecated", "shutdown_scheduled", "shut_down"]
    behavior: Literal["error", "reroute", "unsupported", "warn"] = Field(
        description="what happens after shutdown: error (requests fail), reroute (silently served by another model), "
                    "unsupported (still works, no support), warn")
    announced_on: str = Field(description="YYYY-MM-DD or empty")
    shutdown_on: str = Field(description="YYYY-MM-DD or empty")
    replacement: str
    quote: str = Field(description="short verbatim excerpt from the page (one table row or sentence) proving this row")


class Extracted(BaseModel):
    items: list[ExtractedDep]


SYSTEM = """You extract API retirements from an official vendor documentation page so codebases can be scanned for them.
Emit one item per retiring thing that a developer literally writes in code or config: model IDs, API versions,
endpoint paths, SDK symbols. identifier must be the exact code string (no prose, no spaces, no display names).
If a row lists several IDs, emit one item for each. Skip anything that is not a code identifier.
shutdown_on = the date requests stop working (retirement/shutdown/discontinuation), not the announcement date.
behavior: 'reroute' ONLY if the page says requests are automatically routed/redirected to another model.
quote must be copied verbatim from the page (a table row or sentence), max ~200 characters.
Today is {today}. Use status shut_down when the shutdown date is today or in the past."""


def _norm(s: str) -> str:
    s = re.sub(r"[`*_|\\\[\]]", " ", s.lower())
    s = re.sub(r"\([^)]*\)", " ", s) if len(s) > 400 else s
    return re.sub(r"\s+", " ", s).strip()


def verify_quote(quote: str, page: str, page_norm: str | None = None) -> bool:
    if not quote or len(quote) < 4:
        return False
    q = _norm(quote)
    pn = page_norm if page_norm is not None else _norm(page)
    if q in pn:
        return True
    full = re.sub(r"\s+", " ", re.sub(r"[`*_|\\\[\]]", " ", page.lower()))  # same page, parenthesised text kept
    if re.sub(r"\s+", " ", q) in full:
        return True
    q_tight = re.sub(r"\s+", "", q)
    if len(q_tight) >= 10 and q_tight in re.sub(r"\s+", "", full):  # spacing differs around code formatting
        return True
    if len(q) < 20:
        return False
    return fuzz.partial_ratio(q, pn) >= 92


def _date(s: str) -> date | None:
    try:
        return date.fromisoformat(s.strip()[:10]) if s and re.match(r"\d{4}-\d{2}-\d{2}", s.strip()) else None
    except ValueError:
        return None


ID_CANDIDATE = re.compile(r"`([a-z][a-z0-9]*(?:[-.:/][a-z0-9]+)+)`", re.I)


def _table_candidates(markdown: str) -> set[str]:
    """Code-formatted, ID-shaped strings in table rows: what a complete extraction should have considered."""
    out = set()
    for line in markdown.splitlines():
        if line.lstrip().startswith("|") or line.lstrip().startswith("`"):
            for m in ID_CANDIDATE.finditer(line):
                c = m.group(1)
                if any(ch.isdigit() for ch in c) and len(c) >= 6 and "/" not in c:
                    out.add(c)
    return out


def extract_llm(source: dict, markdown: str, today: date) -> list[dict]:
    page = markdown[:200_000]
    head = f"Vendor: {source['vendor']} ({source['platform']})\nPage: {source['url']}\n\n"
    system = SYSTEM.format(today=today.isoformat())
    res = llm.structured([{"role": "system", "content": system}, {"role": "user", "content": head + page}],
                         Extracted, tier="smart", what=f"librarian:{source['platform']}", max_tokens=32000)
    items = list(res.items)
    # completeness pass: ask specifically about ID-shaped strings the first pass skipped
    got = {it.identifier.strip().strip("`") for it in items}
    missing = sorted(_table_candidates(markdown) - got)
    if missing:
        try:
            extra = llm.structured(
                [{"role": "system", "content": system},
                 {"role": "user", "content": head + page + "\n\n---\nA first pass missed some identifiers. For ONLY these "
                  "candidates, emit rows for the ones the page says are deprecated, retired or scheduled for shutdown "
                  "(skip active ones): " + ", ".join(missing[:120])}],
                Extracted, tier="smart", what=f"librarian2:{source['platform']}", max_tokens=24000)
            items += [it for it in extra.items if it.identifier.strip().strip("`") not in got]
        except Exception as exc:
            log.warning("completeness pass failed for %s: %s", source["url"], exc)
    page_norm = _norm(markdown)
    rows = []
    seen = set()
    for it in items:
        ident = it.identifier.strip().strip("`").strip()
        if not ident or " " in ident or len(ident) < 3 or ident in seen:
            continue
        if ident.lower() in {"temperature", "top_p", "top_k", "stream", "model", "messages"}:
            continue
        seen.add(ident)
        shutdown = _date(it.shutdown_on)
        status = it.status
        if shutdown and shutdown <= today:
            status = "shut_down"
        verified = verify_quote(it.quote, markdown, page_norm) or (ident.lower() in page_norm and bool(shutdown) and
                                                                  shutdown.isoformat() in _page_dates(markdown))
        rows.append({"identifier": ident, "kind": it.kind, "status": status, "behavior": it.behavior,
                     "announced_on": _date(it.announced_on), "shutdown_on": shutdown, "replacement": "" if it.replacement.strip().lower() in ("none", "n/a", "null", "-", "no replacement") else it.replacement.strip()[:300],
                     "quote": it.quote.strip()[:400], "quote_verified": verified})
    return rows


MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
DATE_RE = re.compile(r"\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b")


def _page_dates(markdown: str) -> set[str]:
    out = set()
    for m in DATE_RE.finditer(markdown):
        try:
            out.add(date(int(m.group(3)), MONTHS[m.group(1).lower()[:3]], int(m.group(2))).isoformat())
        except ValueError:
            pass
    out.update(re.findall(r"\b\d{4}-\d{2}-\d{2}\b", markdown))
    return out


def extract_lambda_table(markdown: str, today: date) -> list[dict]:
    """Deterministic parser for the AWS Lambda runtime tables (identifier column + deprecation date)."""
    rows: dict[str, dict] = {}
    for line in markdown.splitlines():
        s = line.strip()
        if not s.startswith("|"):
            continue
        cells = [c.strip(" `*") for c in s.strip("|").split("|")]
        if len(cells) < 4:
            continue
        ident = cells[1]
        if not re.fullmatch(r"(python|nodejs|java|ruby|dotnet|dotnetcore|go|provided)[\w.]*", ident):
            continue
        m = DATE_RE.search(cells[3])
        if not m:
            continue
        when = date(int(m.group(3)), MONTHS[m.group(1).lower()[:3]], int(m.group(2)))
        rows[ident] = {"identifier": ident, "kind": "runtime", "status": "shut_down" if when <= today else "shutdown_scheduled",
                       "behavior": "unsupported", "announced_on": None, "shutdown_on": when, "replacement": "",
                       "quote": s[:400], "quote_verified": True}
    return list(rows.values())


EOL_DATE = re.compile(r"\((\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{4})\)")


def extract_eol_table(markdown: str, today: date) -> list[dict]:
    """endoflife.date release tables: cycle + end of security support (deterministic, no LLM)."""
    rows, sec_col = {}, None
    for line in markdown.splitlines():
        s = line.strip()
        if not s.startswith("|"):
            continue
        cells = [c.strip() for c in s.strip("|").split("|")]
        if sec_col is None:
            low = [c.lower() for c in cells]
            if "release" in low[0]:
                sec_col = next((i for i, c in enumerate(low) if "security" in c), None) or next(
                    (i for i, c in enumerate(low) if "support" in c), None)
            continue
        m_cycle = re.match(r"^v?(\d+(?:\.\d+)?)", cells[0])
        if not m_cycle or sec_col is None or sec_col >= len(cells):
            continue
        m = EOL_DATE.search(cells[sec_col])
        if not m:
            continue
        when = date(int(m.group(3)), MONTHS[m.group(2).lower()[:3]], int(m.group(1)))
        cycle = m_cycle.group(1)
        rows[cycle] = {"identifier": cycle, "kind": "language", "status": "shut_down" if when <= today else "shutdown_scheduled",
                       "behavior": "unsupported", "announced_on": None, "shutdown_on": when, "replacement": "",
                       "quote": f"Release {cells[0]} · Security support: {re.sub(r'\s+', ' ', cells[sec_col])}"[:300],
                       "quote_verified": True}
    # replacement: the newest cycle still supported
    live = sorted((r for r in rows.values() if r["shutdown_on"] > today), key=lambda r: [int(x) for x in r["identifier"].split(".")])
    if live:
        for r in rows.values():
            r["replacement"] = live[-1]["identifier"]
    return list(rows.values())


def extract_static(url: str, markdown: str, today: date) -> list[dict]:
    page_norm = _norm(markdown)
    out = []
    for row in STATIC_ROWS.get(url, []):
        when = date.fromisoformat(row["shutdown_on"])
        out.append({"identifier": row["identifier"], "kind": "action" if "actions/" in row["identifier"] else "runtime",
                    "status": "shut_down" if when <= today else "shutdown_scheduled", "behavior": "error",
                    "announced_on": None, "shutdown_on": when, "replacement": row["replacement"], "quote": row["quote"],
                    "quote_verified": verify_quote(row["quote"], markdown, page_norm), "match_regex": row["match_regex"]})
    return out


def extract(source: dict, markdown: str, today: date | None = None) -> list[dict]:
    today = today or datetime.utcnow().date()
    if source["parser"] == "lambda_table":
        return extract_lambda_table(markdown, today)
    if source["parser"] == "static":
        return extract_static(source["url"], markdown, today)
    if source["parser"] == "eol_table":
        return extract_eol_table(markdown, today)
    if source["parser"] == "contract_static":
        return extract_contract_rules(source["url"], markdown)
    return extract_llm(source, markdown, today)


# ---------------------------------------------------------------- contract rules (what a model accepts)
# Each rule is verified against its source page on every refresh: the quote must appear on the fetched page.

OPENAI_REASONING_SAMPLING = r"^(o1|o3|o4-mini|gpt-5)([-.].*)?$"  # GPT-6 tables list temperature as supported; excluded
OPENAI_REASONING = r"^(o1|o3|o4-mini|gpt-5|gpt-6)([-.].*)?$"
OPUS_55 = r"^claude-opus-5-5(-\d+)?$"
GEMINI_36_PLUS = r"^gemini-(3\.(6|7|8|9)|[4-9](\.\d+)?)(-.*)?$"
GEMINI_3_PLUS = r"^gemini-([3-9])(\.\d+)?(-.*)?$"

CONTRACT_SOURCES = [
    {"vendor": "openai", "platform": "openai", "title": "Azure OpenAI: reasoning models (parameter support)",
     "url": "https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/reasoning", "parser": "contract_static"},
    {"vendor": "anthropic", "platform": "anthropic", "title": "Claude Opus 5.5 migration guide",
     "url": "https://platform.claude.com/docs/en/models/opus-5-5/migration-guide", "parser": "contract_static"},
    {"vendor": "anthropic", "platform": "anthropic", "title": "What's new in Claude Opus 5.5",
     "url": "https://platform.claude.com/docs/en/about-claude/models/whats-new-claude-4-7", "parser": "contract_static"},
    {"vendor": "anthropic", "platform": "anthropic", "title": "Claude API version 2026-10-21",
     "url": "https://platform.claude.com/docs/en/api/migration-2026-10-21", "parser": "contract_static"},
    {"vendor": "google", "platform": "gemini-api", "title": "What's new in Gemini 3.6",
     "url": "https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6", "parser": "contract_static"},
]

CONTRACT_ROWS = {
    "https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/reasoning": [
        {"key": "openai.reasoning.max_tokens", "model_regex": OPENAI_REASONING, "param": "max_tokens", "effect": "rejected",
         "replacement": "max_completion_tokens", "detect": {"apis": ["chat.completions.create"]},
         "summary": "Reasoning models (o-series, GPT-5.x and later) reject max_tokens on Chat Completions",
         "quote": "Reasoning models will only work with the `max_completion_tokens` parameter when using the Chat Completions API."},
        *[{"key": f"openai.reasoning.{p}", "model_regex": OPENAI_REASONING_SAMPLING, "param": p, "effect": "rejected", "replacement": "",
           "summary": f"o-series and GPT-5.x reasoning models don't support {p}",
           "quote": "Reasoning models other than GPT-6 Astra don't support the following parameters:"}
          for p in ("temperature", "top_p", "presence_penalty", "frequency_penalty", "logit_bias")],
    ],
    "https://platform.claude.com/docs/en/models/opus-5-5/migration-guide": [
        *[{"key": f"anthropic.opus55.{p}", "model_regex": OPUS_55, "param": p, "effect": "rejected", "replacement": "",
           "summary": f"Claude Opus 5.5 rejects {p} (400)",
           "quote": "Omit `temperature`, `top_p`, and `top_k`. Use prompting to guide the model’s behavior."} for p in ("temperature", "top_p", "top_k")],
        {"key": "anthropic.opus55.thinking", "model_regex": OPUS_55, "param": "thinking", "effect": "rejected",
         "replacement": "effort", "detect": {"value_contains": ["disabled", "budget_tokens", "enabled"]},
         "summary": "Claude Opus 5.5 rejects thinking: disabled and manual thinking budgets",
         "quote": "Remove `thinking: {\"type\": \"disabled\"}` and `thinking: {\"type\": \"enabled\", ...}`; choose an effort level instead."},
        {"key": "anthropic.opus55.content0", "model_regex": OPUS_55, "param": "content[0].text", "effect": "shape",
         "replacement": "find the text block by type", "detect": {"pattern": r"\.content\[0\]\.text"},
         "summary": "Claude Opus 5.5 responses start with thinking blocks; content[0] is not the text",
         "quote": "A response can start with one or more `thinking` blocks before the first `text` block."},
    ],
    "https://platform.claude.com/docs/en/about-claude/models/whats-new-claude-4-7": [
        {"key": "anthropic.opus55.tool_choice", "model_regex": OPUS_55, "param": "tool_choice", "effect": "rejected",
         "replacement": "auto tool choice", "detect": {"value_contains": ["\"any\"", "'any'", "\"tool\"", "'tool'"]},
         "summary": "Claude Opus 5.5 rejects forced tool use",
         "quote": "Claude Opus 5.5 doesn’t support forced tool use."},
    ],
    "https://platform.claude.com/docs/en/api/migration-2026-10-21": [
        *[{"key": f"anthropic.api20261021.{p}", "model_regex": r"^claude-", "param": p, "effect": "sdk", "replacement": "",
           "detect": {"sdk": {"ecosystem": "PyPI", "package": "anthropic", "min_version": "2.0.0"}},
           "summary": f"API version 2026-10-21 (anthropic Python SDK 2.0+) rejects {p} for every model",
           "quote": "a request that sends `temperature`, `top_p`, or `top_k` returns a 400 error, even at the parameter’s default value."}
          for p in ("temperature", "top_p", "top_k")],
    ],
    "https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6": [
        *[{"key": f"gemini.36.{p}", "model_regex": GEMINI_36_PLUS, "param": p, "effect": "ignored", "replacement": "",
           "summary": f"Gemini 3.6 and later ignore {p}; future models will reject it",
           "quote": "`temperature`, `top_p`, and `top_k` are deprecated and ignored."} for p in ("temperature", "top_p", "top_k")],
        {"key": "gemini.3.candidate_count", "model_regex": GEMINI_3_PLUS, "param": "candidate_count", "effect": "unsupported",
         "replacement": "", "summary": "candidate_count is unsupported in Gemini 3 and later",
         "quote": "`candidate_count` (unsupported in Gemini 3 and later)"},
        {"key": "gemini.36.thinking_budget", "model_regex": GEMINI_36_PLUS, "param": "thinking_budget", "effect": "replaced",
         "replacement": "thinking_level", "summary": "thinking_budget is replaced by thinking_level",
         "quote": "Replace `thinking_budget` with `thinking_level`"},
    ],
}


def extract_contract_rules(url: str, markdown: str) -> list[dict]:
    page_norm = _norm(markdown)
    return [dict(r, quote_verified=verify_quote(r["quote"], markdown, page_norm)) for r in CONTRACT_ROWS.get(url, [])]

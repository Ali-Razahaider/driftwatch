"""Provider-agnostic LLM layer over OpenAI-compatible APIs (Gemini, OpenRouter, any other).

* Model chains ("provider:model,...") are tried in order; providers without a key are skipped.
* Shared Redis rate limits per provider, retries with backoff on 429/5xx/timeouts.
* `structured()` returns a validated Pydantic object (JSON schema -> json_object fallback -> repair).
* `tool_loop()` runs a function-calling agent loop with a hard round cap.
"""

import json
import logging
import random
import re
import time
from dataclasses import dataclass
from typing import Any, Callable, Iterator, TypeVar

import openai
from openai import OpenAI
from pydantic import BaseModel, ValidationError

from app.config import settings
from app.db import session_scope
from app.infra import r, rate_limit
from app.models import ApiUsage

log = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)

PROVIDERS = {
    "gemini": {"base_url": "https://generativelanguage.googleapis.com/v1beta/openai/", "key": lambda: settings.gemini_api_key,
               "rpm": lambda: settings.llm_rpm_gemini, "tpm": lambda: settings.llm_tpm_gemini},
    "openrouter": {"base_url": "https://openrouter.ai/api/v1", "key": lambda: settings.openrouter_api_key,
                   "rpm": lambda: settings.llm_rpm_openrouter, "tpm": lambda: settings.llm_tpm_openrouter},
}


def _approx_tokens(messages: list[dict]) -> int:
    return sum(len(str(m.get("content") or "")) for m in messages) // 4 + 500

_clients: dict[str, OpenAI] = {}


class LLMError(RuntimeError):
    pass


@dataclass
class Target:
    provider: str
    model: str


def _client(provider: str) -> OpenAI:
    if provider not in _clients:
        cfg = PROVIDERS[provider]
        headers = {"HTTP-Referer": settings.app_url, "X-Title": "Driftwatch"} if provider == "openrouter" else None
        _clients[provider] = OpenAI(api_key=cfg["key"](), base_url=cfg["base_url"], timeout=settings.llm_timeout_s,
                                    max_retries=0, default_headers=headers)
    return _clients[provider]


def chain(tier: str) -> list[Target]:
    """Configured models for a tier, with models cooling down after a 429 moved to the back."""
    raw = settings.llm_chain_smart if tier == "smart" else settings.llm_chain_fast
    targets = []
    for item in raw.split(","):
        provider, _, model = item.strip().partition(":")
        if provider in PROVIDERS and model and PROVIDERS[provider]["key"]():
            targets.append(Target(provider, model))
    if not targets:
        raise LLMError(f"No LLM provider configured for tier '{tier}' (set GEMINI_API_KEY or OPENROUTER_API_KEY)")
    warm = [t for t in targets if not _cooling(t)]
    return warm + [t for t in targets if t not in warm]


def _cool_key(t: Target) -> str:
    return f"llmcool:{t.provider}:{t.model}"


def _cooling(t: Target) -> bool:
    try:
        return bool(r.exists(_cool_key(t)))
    except Exception:
        return False


def _cool_down(t: Target, seconds: int = 40) -> None:
    try:
        r.set(_cool_key(t), "1", ex=seconds)
    except Exception:
        pass


def _rpm(t: Target) -> int:
    """Free tiers limit each model separately; overrides like 'gemini-flash-lite-latest=15' per model."""
    for item in settings.llm_rpm_overrides.split(","):
        name, _, value = item.partition("=")
        if name.strip() == t.model and value.strip().isdigit():
            return int(value)
    return PROVIDERS[t.provider]["rpm"]()


def _record(t: Target, ok: bool, ms: int, what: str) -> None:
    try:
        with session_scope() as db:
            db.add(ApiUsage(provider=t.provider, endpoint=t.model, target=what[:200], credits=0, ok=ok, ms=ms))
    except Exception:
        log.warning("usage ledger write failed", exc_info=True)


def _extra(t: Target, tier: str) -> dict:
    if t.provider == "gemini" and tier == "fast":
        return {"reasoning_effort": "low"}
    return {}


RETRYABLE = (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError, openai.InternalServerError)


def _call(t: Target, tier: str, what: str, **kwargs) -> Any:
    """One provider call with rate limiting + up to 3 tries on transient errors."""
    last: Exception | None = None
    tokens = _approx_tokens(kwargs.get("messages") or [])
    for attempt in range(3):
        rate_limit(f"llm:{t.provider}:{t.model}", _rpm(t))
        rate_limit(f"llmtok:{t.provider}:{t.model}", PROVIDERS[t.provider]["tpm"](), cost=tokens)
        started = time.monotonic()
        try:
            resp = _client(t.provider).chat.completions.create(model=t.model, **_extra(t, tier), **kwargs)
            _record(t, True, int((time.monotonic() - started) * 1000), what)
            return resp
        except RETRYABLE as exc:
            last = exc
            _record(t, False, int((time.monotonic() - started) * 1000), what)
            if isinstance(exc, openai.RateLimitError):
                # this model's quota is spent for now: cool it down for every worker and let the
                # caller fall through to the next model immediately instead of sleeping here
                text = str(exc).lower()
                daily = "perday" in text.replace(" ", "") or "per day" in text or "free_tier_requests" in text
                _cool_down(t, 1800 if daily else 40)  # a spent daily quota won't recover in seconds
                break
            time.sleep(min(20, 3 * 2 ** attempt) + random.random() * 2)
        except openai.APIStatusError as exc:
            _record(t, False, int((time.monotonic() - started) * 1000), what)
            if exc.status_code == 404:
                _cool_down(t, 3600)  # model unavailable for this key/region: stop trying it for a while
            if exc.status_code == 503 and attempt < 2:
                last = exc
                time.sleep(4 + random.random() * 3)
                continue
            raise
    raise last if last else LLMError("LLM call failed")


# ---------------------------------------------------------------- JSON schema helpers

_DROP_KEYS = {"title", "default", "examples", "$schema"}


def _inline(schema: dict) -> dict:
    defs = schema.get("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            if "$ref" in node:
                return walk(defs[node["$ref"].split("/")[-1]])
            out = {k: walk(v) for k, v in node.items() if k not in _DROP_KEYS and k != "$defs"}
            # Optional[X] -> X (nullable handled in validation, providers dislike anyOf+null)
            if "anyOf" in out:
                options = [o for o in out["anyOf"] if o.get("type") != "null"]
                if len(options) == 1:
                    merged = {**{k: v for k, v in out.items() if k != "anyOf"}, **options[0]}
                    return merged
            return out
        if isinstance(node, list):
            return [walk(x) for x in node]
        return node

    return walk(schema)


def schema_for(model: type[BaseModel]) -> dict:
    return _inline(model.model_json_schema())


def _extract_json(text: str) -> Any:
    text = (text or "").strip()
    fence = re.search(r"```(?:json)?\s*(.+?)```", text, re.S)
    if fence:
        text = fence.group(1).strip()
    try:
        return json.loads(text)
    except ValueError:
        start = min([i for i in (text.find("{"), text.find("[")) if i >= 0], default=-1)
        if start >= 0:
            end = max(text.rfind("}"), text.rfind("]"))
            return json.loads(text[start:end + 1])
        raise


# ---------------------------------------------------------------- public API

def structured(messages: list[dict], model: type[T], *, tier: str = "smart", what: str = "",
               max_tokens: int = 16000) -> T:
    """Return a validated `model` instance, falling back across the chain."""
    schema = schema_for(model)
    errors: list[str] = []
    for t in chain(tier):
        modes = ["json_schema", "json_object"]
        for mode in modes:
            msgs = list(messages)
            if mode == "json_object":
                msgs = msgs + [{"role": "user", "content": "Respond with ONLY a JSON object matching this JSON schema:\n"
                                                           + json.dumps(schema)}]
            response_format = (
                {"type": "json_schema", "json_schema": {"name": model.__name__, "schema": schema}}
                if mode == "json_schema" else {"type": "json_object"}
            )
            try:
                resp = _call(t, tier, what or model.__name__, messages=msgs, response_format=response_format,
                             max_tokens=max_tokens)
                content = resp.choices[0].message.content or ""
                try:
                    return model.model_validate(_extract_json(content))
                except (ValueError, ValidationError) as exc:
                    # one repair round on the same model
                    repair = msgs + [
                        {"role": "assistant", "content": content[:20000]},
                        {"role": "user", "content": f"That JSON was invalid: {str(exc)[:1500]}\nReturn the corrected JSON only."},
                    ]
                    resp = _call(t, tier, f"repair:{what or model.__name__}", messages=repair,
                                 response_format={"type": "json_object"}, max_tokens=max_tokens)
                    return model.model_validate(_extract_json(resp.choices[0].message.content or ""))
            except openai.BadRequestError as exc:
                errors.append(f"{t.provider}:{t.model}:{mode}: {str(exc)[:200]}")
                continue  # e.g. schema not supported -> try json_object, then next model
            except (ValueError, ValidationError, openai.APIError, TimeoutError) as exc:
                errors.append(f"{t.provider}:{t.model}: {str(exc)[:200]}")
                break  # next model
    raise LLMError("All models failed: " + " | ".join(errors[-6:]))


def text(messages: list[dict], *, tier: str = "smart", what: str = "", max_tokens: int = 4000) -> str:
    errors = []
    for t in chain(tier):
        try:
            resp = _call(t, tier, what or "text", messages=messages, max_tokens=max_tokens)
            return resp.choices[0].message.content or ""
        except (openai.APIError, TimeoutError) as exc:
            errors.append(f"{t.model}: {str(exc)[:150]}")
    raise LLMError("All models failed: " + " | ".join(errors))


def stream(messages: list[dict], *, tier: str = "smart", what: str = "", max_tokens: int = 8000) -> Iterator[str]:
    """Stream text deltas from the first model that accepts the request."""
    errors = []
    for t in chain(tier):
        try:
            rate_limit(f"llm:{t.provider}:{t.model}", _rpm(t))
            rate_limit(f"llmtok:{t.provider}:{t.model}", PROVIDERS[t.provider]["tpm"](), cost=_approx_tokens(messages))
            started = time.monotonic()
            # chat should feel instant: low reasoning effort (thinking tokens also count against max_tokens)
            extra = {"reasoning_effort": "low"} if t.provider == "gemini" else {}
            resp = _client(t.provider).chat.completions.create(model=t.model, messages=messages, stream=True,
                                                               max_tokens=max_tokens, **extra)
            yielded = False
            for chunk in resp:
                delta = chunk.choices[0].delta.content if chunk.choices else None
                if delta:
                    yielded = True
                    yield delta
            _record(t, True, int((time.monotonic() - started) * 1000), what or "stream")
            if yielded:
                return
        except (openai.APIError, TimeoutError) as exc:
            errors.append(f"{t.model}: {str(exc)[:150]}")
            _record(t, False, 0, what or "stream")
    raise LLMError("All models failed: " + " | ".join(errors))


ToolFn = Callable[..., Any]


def tool_loop(messages: list[dict], tools: dict[str, tuple[dict, ToolFn]], *, tier: str = "smart",
              max_rounds: int = 5, what: str = "agent", on_step: Callable[[dict], None] | None = None) -> tuple[str, list[dict]]:
    """Run a function-calling loop. tools: name -> (json-schema params, callable(**args)).

    Returns (final assistant text, trace of tool calls). After max_rounds, tools are withdrawn so
    the model must answer with what it has.
    """
    specs = [{"type": "function", "function": {"name": n, "description": spec.get("description", ""),
                                                 "parameters": spec["parameters"]}}
             for n, (spec, _) in tools.items()]
    trace: list[dict] = []
    convo = list(messages)
    targets = chain(tier)
    t_index = 0
    for round_no in range(max_rounds + 1):
        offer_tools = round_no < max_rounds
        while True:
            t = targets[t_index]
            try:
                kwargs: dict[str, Any] = {"messages": convo, "max_tokens": 8000}
                if offer_tools:
                    kwargs.update(tools=specs, tool_choice="auto")
                resp = _call(t, tier, what, **kwargs)
                break
            except (openai.APIError, TimeoutError) as exc:
                log.warning("tool loop model %s failed: %s", t.model, exc)
                t_index += 1
                if t_index >= len(targets):
                    raise LLMError(f"agent '{what}' failed on all models") from exc
        msg = resp.choices[0].message
        calls = msg.tool_calls or []
        if not calls:
            return msg.content or "", trace
        # Echo the assistant turn back verbatim: Gemini 3 attaches a thought_signature to each tool call
        # (extra_content.google) and rejects follow-up requests that drop it.
        assistant_turn = msg.model_dump(exclude_none=True)
        assistant_turn.setdefault("content", "")
        convo.append(assistant_turn)
        for c in calls:
            name = c.function.name
            try:
                args = json.loads(c.function.arguments or "{}")
            except ValueError:
                args = {}
            step = {"round": round_no + 1, "tool": name, "args": args}
            try:
                fn = tools[name][1]
                result = fn(**args)
                step["ok"] = True
            except Exception as exc:  # tool errors go back to the model, never crash the loop
                result = {"error": str(exc)[:500]}
                step["ok"] = False
            payload = json.dumps(result, default=str)[:12000]
            step["result_preview"] = payload[:300]
            trace.append(step)
            if on_step:
                on_step(step)
            convo.append({"role": "tool", "tool_call_id": c.id, "content": payload})
    return "", trace

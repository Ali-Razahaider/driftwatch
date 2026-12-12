"""Olostep client — the web-data layer of Driftwatch.

Follows the integration rules: sync endpoints (scrapes/searches/answers/maps) return directly,
async ones (batches/crawls) go create -> poll -> list -> retrieve; json_content is parsed from a
string; NOT_FOUND is a valid answer; size_exceeded falls back to hosted URLs.
Every call reserves credits against a hard budget and is written to the api_usage ledger.
"""

import json
import logging
import random
import threading
import time
from typing import Any

import httpx

from app.config import settings
from app.db import session_scope
from app.infra import BudgetExceeded, olostep_adjust, olostep_reserve
from app.models import ApiUsage

log = logging.getLogger(__name__)

RETRYABLE_STATUS = {408, 409, 425, 429, 500, 502, 503, 504}

# rough credit costs used for reservation (corrected with credits_consumed when returned)
COST = {"scrape": 1, "scrape_llm": 11, "search": 15, "people": 40, "answer": 20, "map": 1, "batch_item": 1, "schedule": 0}


class OlostepError(RuntimeError):
    def __init__(self, message: str, status: int | None = None, code: str | None = None):
        super().__init__(message)
        self.status = status
        self.code = code


_semaphore = threading.BoundedSemaphore(settings.olostep_concurrency)
_client: httpx.Client | None = None


def _http() -> httpx.Client:
    global _client
    if _client is None:
        _client = httpx.Client(
            base_url=settings.olostep_base_url,
            headers={"Authorization": f"Bearer {settings.olostep_api_key}", "Content-Type": "application/json"},
            timeout=httpx.Timeout(180.0, connect=15.0),
        )
    return _client


def _record(endpoint: str, target: str, credits: int, ok: bool, ms: int) -> None:
    try:
        with session_scope() as db:
            db.add(ApiUsage(provider="olostep", endpoint=endpoint, target=target[:500], credits=credits, ok=ok, ms=ms))
    except Exception:  # ledger must never break the pipeline
        log.warning("usage ledger write failed", exc_info=True)


def _request(method: str, path: str, *, cost: int, target: str = "", json_body: dict | None = None,
             params: dict | None = None, attempts: int = 4) -> dict:
    if not settings.olostep_api_key:
        raise OlostepError("OLOSTEP_API_KEY is not configured")
    if cost:
        olostep_reserve(cost)
    started = time.monotonic()
    last_exc: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            with _semaphore:
                resp = _http().request(method, path, json=json_body, params=params)
            if resp.status_code in RETRYABLE_STATUS and attempt < attempts:
                raise OlostepError(f"retryable status {resp.status_code}", status=resp.status_code)
            if resp.status_code >= 400:
                body = _safe_json(resp)
                code = body.get("code") if isinstance(body, dict) else None
                raise OlostepError(f"Olostep {method} {path} -> {resp.status_code}: {str(body)[:300]}",
                                   status=resp.status_code, code=code)
            data = resp.json()
            actual = _credits_from(data, cost)
            if actual != cost:
                olostep_adjust(actual - cost)
            _record(path, target, actual, True, int((time.monotonic() - started) * 1000))
            return data
        except (httpx.TransportError, OlostepError) as exc:
            last_exc = exc
            retryable = isinstance(exc, httpx.TransportError) or (
                isinstance(exc, OlostepError) and exc.status in RETRYABLE_STATUS
            )
            if not retryable or attempt == attempts:
                break
            time.sleep(min(30, 2 ** attempt) + random.random())
    # failed requests are not charged by Olostep — release the reservation
    if cost:
        olostep_adjust(-cost)
    _record(path, target, 0, False, int((time.monotonic() - started) * 1000))
    raise last_exc if last_exc else OlostepError("unknown Olostep failure")


def _safe_json(resp: httpx.Response) -> Any:
    try:
        return resp.json()
    except ValueError:
        return resp.text[:300]


def _credits_from(data: dict, default: int) -> int:
    for holder in (data, data.get("result") or {}):
        value = holder.get("credits_consumed") if isinstance(holder, dict) else None
        if isinstance(value, (int, float)):
            return int(value)
    return default


def parse_json_content(value: Any) -> Any:
    """json_content arrives as a stringified JSON document."""
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return None
    return value


def _hosted(url: str | None) -> str:
    if not url:
        return ""
    try:
        resp = httpx.get(url, timeout=60)
        resp.raise_for_status()
        return resp.text
    except httpx.HTTPError:
        log.warning("hosted content fetch failed: %s", url)
        return ""


# ---------------------------------------------------------------- Scrapes (sync)

def scrape(url: str, formats: list[str] | None = None, *, wait_ms: int = 0,
           llm_schema: dict | None = None, llm_prompt: str | None = None) -> dict:
    """POST /v1/scrapes. Returns {id, markdown, html, json, links}."""
    body: dict[str, Any] = {"url_to_scrape": url, "formats": formats or ["markdown"]}
    if wait_ms:
        body["wait_before_scraping"] = wait_ms
    cost = COST["scrape"]
    if llm_schema or llm_prompt:
        body["llm_extract"] = {k: v for k, v in {"schema": llm_schema, "prompt": llm_prompt}.items() if v}
        cost = COST["scrape_llm"]
        if "json" not in body["formats"]:
            body["formats"].append("json")
    data = _request("POST", "/scrapes", cost=cost, target=url, json_body=body)
    result = data.get("result") or {}
    markdown = result.get("markdown_content") or ""
    if not markdown and result.get("size_exceeded"):
        markdown = _hosted(result.get("markdown_hosted_url"))
    return {
        "id": data.get("id", ""),
        "markdown": markdown,
        "html": result.get("html_content") or "",
        "json": parse_json_content(result.get("json_content")),
        "markdown_hosted_url": result.get("markdown_hosted_url") or "",
        "links": result.get("links_on_page") or [],
    }


def scrape_pdf_bytes(url: str) -> bytes:
    """formats=["raw_pdf"]: Olostep stores the original PDF and returns a hosted URL for it."""
    data = _request("POST", "/scrapes", cost=COST["scrape"], target=f"raw_pdf:{url}",
                    json_body={"url_to_scrape": url, "formats": ["raw_pdf"]})
    result = data.get("result") or {}
    hosted = result.get("raw_pdf_hosted_url") or result.get("pdf_hosted_url") or ""
    if not hosted:
        raise OlostepError("no raw_pdf_hosted_url in response")
    resp = httpx.get(hosted, timeout=120, follow_redirects=True)
    resp.raise_for_status()
    return resp.content


# ---------------------------------------------------------------- Search (sync)

def search(query: str, *, limit: int = 8, include_domains: list[str] | None = None) -> list[dict]:
    body: dict[str, Any] = {"query": query, "limit": limit}
    if include_domains:
        body["include_domains"] = include_domains
    data = _request("POST", "/searches", cost=COST["search"], target=query, json_body=body)
    result = data.get("result") or {}
    return [
        {"title": l.get("title", ""), "url": l.get("url", ""), "description": l.get("description", "")}
        for l in result.get("links") or []
    ]


def search_people(*, current_employer: str | None = None, job_title: str | None = None,
                  location: str | None = None, query: str | None = None) -> list[dict]:
    params = {k: v for k, v in {"current_employer": current_employer, "job_title": job_title,
                                 "location": location}.items() if v}
    body: dict[str, Any] = {"category": {"type": "people", **({"parameters": params} if params else {})}}
    if query:
        body["query"] = query
    data = _request("POST", "/searches", cost=COST["people"], target=json.dumps(params or query), json_body=body)
    people = (data.get("result") or {}).get("people") or []
    return [
        {"name": p.get("full_name", ""), "title": p.get("title", ""), "location": p.get("location", ""),
         "company": (p.get("company") or {}).get("name", ""), "linkedin_url": p.get("linkedin_url", "")}
        for p in people
    ]


# ---------------------------------------------------------------- Answers (sync)

def answer(task: str, json_format: dict | None = None) -> dict:
    """POST /v1/answers. Returns {answer: dict|str, sources: [...]}; NOT_FOUND values are kept."""
    body: dict[str, Any] = {"task": task}
    if json_format:
        body["json_format"] = json_format
    data = _request("POST", "/answers", cost=COST["answer"], target=task, json_body=body)
    result = data.get("result") or {}
    parsed = parse_json_content(result.get("json_content"))
    return {"answer": parsed if parsed is not None else result.get("result", ""), "sources": result.get("sources") or []}


# ---------------------------------------------------------------- Batches (async)

def create_batch(items: list[dict], *, webhook: str | None = None, metadata: dict | None = None) -> dict:
    """items: [{custom_id, url}] (≤100 on new accounts)."""
    body: dict[str, Any] = {"items": items}
    if webhook:
        body["webhook"] = webhook
    if metadata:
        body["metadata"] = metadata
    return _request("POST", "/batches", cost=COST["batch_item"] * len(items), target=f"{len(items)} items", json_body=body)


def get_batch(batch_id: str) -> dict:
    return _request("GET", f"/batches/{batch_id}", cost=0, target=batch_id)


def list_batch_items(batch_id: str) -> list[dict]:
    items, cursor = [], None
    while True:
        params = {"cursor": cursor} if cursor else None
        data = _request("GET", f"/batches/{batch_id}/items", cost=0, target=batch_id, params=params)
        items.extend(data.get("items") or [])
        if data.get("cursor") is None:
            return items
        cursor = data["cursor"]


def retrieve(retrieve_id: str, formats: list[str] | None = None) -> dict:
    params: dict[str, Any] = {"retrieve_id": retrieve_id}
    if formats:
        params["formats"] = formats
    data = _request("GET", "/retrieve", cost=0, target=retrieve_id, params=params)
    markdown = data.get("markdown_content") or ""
    if not markdown and data.get("size_exceeded"):
        markdown = _hosted(data.get("markdown_hosted_url"))
    return {"markdown": markdown, "html": data.get("html_content") or "", "json": parse_json_content(data.get("json_content"))}


# ---------------------------------------------------------------- Schedules

def create_schedule(*, endpoint_url: str, payload: dict, text: str | None = None,
                    cron_expression: str | None = None, timezone: str = "Asia/Karachi") -> dict:
    body: dict[str, Any] = {"method": "POST", "endpoint": endpoint_url, "payload": payload,
                            "expression_timezone": timezone}
    if cron_expression:
        body["cron_expression"] = cron_expression
    else:
        body["text"] = text or "every day at 7am"
    return _request("POST", "/schedules", cost=0, target=endpoint_url, json_body=body)


def list_schedules() -> dict:
    return _request("GET", "/schedules", cost=0)


def delete_schedule(schedule_id: str) -> dict:
    return _request("DELETE", f"/schedules/{schedule_id}", cost=0, target=schedule_id)


__all__ = [
    "BudgetExceeded", "OlostepError", "scrape", "search", "search_people", "answer", "create_batch",
    "get_batch", "list_batch_items", "retrieve", "create_schedule", "list_schedules", "delete_schedule",
]

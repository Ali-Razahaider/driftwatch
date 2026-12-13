"""Knowledge base upkeep: vendor pages -> Olostep -> Librarian agent -> verified deprecation rows.

Daily: one Olostep Batch fetches every source page; pages whose content hash changed are re-read by the
Librarian. On-demand (bootstrap/admin): parallel Olostep scrapes for speed.
"""

import hashlib
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.agents import librarian
from app.celery_app import celery
from app.config import settings
from app.db import session_scope
from app.infra import redis_lock
from app.models import ContractRule, Deprecation, DeprecationChange, Source
from app.olostep import client as olostep

log = logging.getLogger(__name__)
MAX_POLLS = 30


def seed_sources() -> int:
    with session_scope() as db:
        existing = {s.url for s in db.scalars(select(Source))}
        n = 0
        for s in librarian.SOURCES + librarian.CONTRACT_SOURCES:
            if s["url"] not in existing:
                db.add(Source(vendor=s["vendor"], platform=s["platform"], title=s["title"], url=s["url"], parser=s["parser"]))
                n += 1
        return n


def _source_dict(s: Source) -> dict:
    return {"id": s.id, "vendor": s.vendor, "platform": s.platform, "title": s.title, "url": s.url, "parser": s.parser}


def _hash(md: str) -> str:
    return hashlib.sha256(md.encode("utf-8", "ignore")).hexdigest()


def store_snapshot(source_id: int, markdown: str) -> bool:
    """Persist the fetched page; returns True when content changed (needs re-extraction)."""
    now = datetime.now(timezone.utc)
    with session_scope() as db:
        s = db.get(Source, source_id)
        h = _hash(markdown)
        changed = h != s.content_hash
        s.fetched_at = now
        s.last_error = None
        if changed:
            s.content_hash, s.snapshot, s.changed_at = h, markdown, now
        return changed


def upsert_rows(source: dict, rows: list[dict]) -> dict:
    added = updated = 0
    with session_scope() as db:
        first_read = (db.get(Source, source["id"]).item_count or 0) == 0  # initial import isn't "news"
        for r in rows:
            values = {"vendor": source["vendor"], "platform": source["platform"], "identifier": r["identifier"],
                      "kind": r["kind"], "status": r["status"], "behavior": r["behavior"], "announced_on": r.get("announced_on"),
                      "shutdown_on": r.get("shutdown_on"), "replacement": r.get("replacement", ""), "quote": r.get("quote", ""),
                      "quote_verified": r.get("quote_verified", False), "source_id": source["id"], "source_url": source["url"],
                      "match_regex": r.get("match_regex")}
            existing = db.scalar(select(Deprecation).where(Deprecation.platform == source["platform"],
                                                           Deprecation.identifier == r["identifier"]))
            if existing:
                # never let a weaker reading overwrite a verified one
                if existing.quote_verified and not values["quote_verified"]:
                    continue
                if values["quote_verified"] and existing.shutdown_on != values["shutdown_on"] and values["shutdown_on"]:
                    db.add(DeprecationChange(platform=source["platform"], identifier=r["identifier"], change="date_changed",
                                             old_value=str(existing.shutdown_on or ""), new_value=str(values["shutdown_on"]),
                                             source_url=source["url"]))
                elif values["quote_verified"] and existing.behavior != values["behavior"]:
                    db.add(DeprecationChange(platform=source["platform"], identifier=r["identifier"], change="status_changed",
                                             old_value=existing.behavior, new_value=values["behavior"], source_url=source["url"]))
                for k, v in values.items():
                    setattr(existing, k, v)
                updated += 1
            else:
                db.execute(insert(Deprecation).values(**values).on_conflict_do_nothing())
                added += 1
                if not first_read and values["quote_verified"]:
                    db.add(DeprecationChange(platform=source["platform"], identifier=r["identifier"], change="added",
                                             new_value=str(values["shutdown_on"] or ""), source_url=source["url"]))
        s = db.get(Source, source["id"])
        s.item_count = len(rows)
    return {"added": added, "updated": updated}


def upsert_contract_rules(source: dict, rows: list[dict]) -> dict:
    verified = 0
    with session_scope() as db:
        for r in rows:
            rule = db.scalar(select(ContractRule).where(ContractRule.key == r["key"]))
            if not rule:
                rule = ContractRule(key=r["key"])
                db.add(rule)
            rule.vendor, rule.platform = source["vendor"], source["platform"]
            for k in ("model_regex", "param", "effect", "replacement", "summary", "quote", "quote_verified"):
                setattr(rule, k, r.get(k, getattr(rule, k, None)) if k != "replacement" else r.get(k, ""))
            rule.detect = r.get("detect", {})
            rule.source_url = source["url"]
            verified += 1 if r["quote_verified"] else 0
        s = db.get(Source, source["id"])
        s.item_count = len(rows)
    return {"rules": len(rows), "verified": verified}


@celery.task(name="knowledge.extract_source", bind=True, max_retries=2, default_retry_delay=120)
def extract_source(self, source_id: int) -> dict:
    with session_scope() as db:
        s = db.get(Source, source_id)
        src, markdown = _source_dict(s), s.snapshot or ""
    if not markdown:
        return {"source": src["url"], "skipped": "no snapshot"}
    if src["parser"] == "contract_static":
        rows = librarian.extract_contract_rules(src["url"], markdown)
        res = upsert_contract_rules(src, rows)
        log.info("librarian contracts %s: %s", src["url"], res)
        return {"source": src["url"], **res}
    try:
        rows = librarian.extract(src, markdown)
    except Exception as exc:
        with session_scope() as db:
            db.get(Source, source_id).last_error = str(exc)[:500]
        raise self.retry(exc=exc)
    res = upsert_rows(src, rows)
    log.info("librarian %s: %d rows (%s)", src["url"], len(rows), res)
    return {"source": src["url"], "rows": len(rows), **res}


def fetch_now(source_ids: list[int] | None = None, force: bool = False) -> list[dict]:
    """Parallel Olostep scrapes (bootstrap / manual refresh). Returns per-source results."""
    with session_scope() as db:
        q = select(Source).where(Source.active.is_(True))
        if source_ids:
            q = q.where(Source.id.in_(source_ids))
        sources = [_source_dict(s) for s in db.scalars(q)]

    def one(src):
        try:
            md = olostep.scrape(src["url"], formats=["markdown"]).get("markdown") or ""
            if len(md) < 500:
                raise RuntimeError(f"page too short ({len(md)} chars)")
            changed = store_snapshot(src["id"], md)
            return {"id": src["id"], "changed": changed or force}
        except Exception as exc:
            with session_scope() as db:
                db.get(Source, src["id"]).last_error = str(exc)[:500]
            return {"id": src["id"], "error": str(exc)[:200]}

    with ThreadPoolExecutor(6) as ex:
        results = list(ex.map(one, sources))
    return results


@celery.task(name="knowledge.refresh_now")
def refresh_now(force: bool = False) -> dict:
    with redis_lock("knowledge-refresh", ttl_s=1800) as got:
        if not got:
            return {"skipped": "refresh already running"}
        results = fetch_now(force=force)
        changed = [r["id"] for r in results if r.get("changed")]
        for sid in changed:
            extract_source.delay(sid)
        return {"fetched": len(results), "changed": len(changed), "errors": [r for r in results if r.get("error")]}


@celery.task(name="knowledge.refresh_batch")
def refresh_batch() -> dict:
    """Daily: one Olostep Batch for every source page, then poll and diff."""
    with session_scope() as db:
        sources = [_source_dict(s) for s in db.scalars(select(Source).where(Source.active.is_(True)))]
    if not sources:
        return {"queued": 0}
    items = [{"custom_id": str(s["id"]), "url": s["url"]} for s in sources]
    webhook = f"{settings.public_url}/api/internal/olostep-webhook?secret={settings.internal_secret}" if settings.public_url else None
    batch = olostep.create_batch(items, webhook=webhook, metadata={"app": "driftwatch", "kind": "sources"})
    poll_batch.apply_async((batch["id"], 0), countdown=90)
    return {"batch_id": batch["id"], "queued": len(items)}


@celery.task(name="knowledge.poll_batch", bind=True, max_retries=3)
def poll_batch(self, batch_id: str, polls: int = 0) -> dict:
    info = olostep.get_batch(batch_id)
    status = (info.get("status") or "").lower()
    if status not in ("completed", "complete", "done", "finished"):
        if polls < MAX_POLLS:
            poll_batch.apply_async((batch_id, polls + 1), countdown=90)
        return {"batch_id": batch_id, "status": status, "polls": polls}
    changed = []
    for item in olostep.list_batch_items(batch_id):
        sid, rid = item.get("custom_id"), item.get("retrieve_id")
        if not sid or not rid:
            continue
        try:
            md = olostep.retrieve(rid, ["markdown"])["markdown"]
        except Exception:
            log.warning("retrieve failed for source %s", sid, exc_info=True)
            continue
        if md and len(md) >= 500 and store_snapshot(int(sid), md):
            changed.append(int(sid))
    for sid in changed:
        extract_source.delay(sid)
    log.info("batch %s: %d sources changed", batch_id, len(changed))
    return {"batch_id": batch_id, "changed": changed}

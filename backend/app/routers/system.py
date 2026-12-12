import hmac
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.infra import olostep_spent, r as redis_client
from app.models import ApiUsage, Deprecation, FailedTask, Finding, Repo, Scan, Source

router = APIRouter(prefix="/api", tags=["system"])


def require_internal(x_internal_secret: str = Header(default=""), secret: str = Query(default="")) -> None:
    given = x_internal_secret or secret
    if not given or not hmac.compare_digest(given, settings.internal_secret):
        raise HTTPException(403, "Forbidden")


@router.get("/health")
def health(db: Session = Depends(get_db)) -> dict:
    out = {"status": "ok"}
    try:
        db.execute(text("select 1"))
        out["database"] = "ok"
    except Exception:
        out["database"], out["status"] = "down", "degraded"
    try:
        redis_client.ping()
        out["redis"] = "ok"
    except Exception:
        out["redis"], out["status"] = "down", "degraded"
    return out


@router.get("/stats")
def stats(db: Session = Depends(get_db)) -> dict:
    scans = db.scalar(select(func.count()).select_from(Scan).where(Scan.status == "done")) or 0
    repos = db.scalar(select(func.count()).select_from(Repo).where(Repo.latest_scan_id.isnot(None))) or 0
    bombs = db.scalar(select(func.count()).select_from(Finding).where(
        Finding.category == "break", Finding.state.in_(("exploded", "ticking", "rerouted")))) or 0
    exploited = db.scalar(select(func.count()).select_from(Finding).where(Finding.state == "exploited")) or 0
    retirements = db.scalar(select(func.count()).select_from(Deprecation).where(Deprecation.quote_verified.is_(True))) or 0
    sources = db.scalar(select(func.count()).select_from(Source)) or 0
    return {"scans": scans, "repos": repos, "time_bombs_found": bombs, "exploited_found": exploited,
            "retirements_tracked": retirements, "sources": sources}


@router.get("/stats/usage")
def usage(db: Session = Depends(get_db), _=Depends(require_internal)) -> dict:
    since = datetime.now(timezone.utc) - timedelta(days=1)
    rows = db.execute(select(ApiUsage.provider, ApiUsage.endpoint, func.count(), func.sum(ApiUsage.credits))
                      .where(ApiUsage.ts >= since).group_by(ApiUsage.provider, ApiUsage.endpoint)).all()
    return {"olostep_credits_spent": olostep_spent(), "olostep_budget": settings.olostep_credit_budget,
            "last_24h": [{"provider": p, "endpoint": e, "calls": c, "credits": s or 0} for p, e, c, s in rows],
            "failed_tasks": db.scalar(select(func.count()).select_from(FailedTask)) or 0}


@router.post("/internal/refresh")
def refresh(force: bool = False, _=Depends(require_internal)) -> dict:
    from app.tasks.knowledge import refresh_now
    return {"task_id": refresh_now.delay(force).id}


@router.post("/internal/refresh-batch")
def refresh_batch(_=Depends(require_internal)) -> dict:
    from app.tasks.knowledge import refresh_batch as rb
    return {"task_id": rb.delay().id}


@router.post("/internal/watches")
def watches(_=Depends(require_internal)) -> dict:
    from app.tasks.notify import run_watches
    return {"task_id": run_watches.delay().id}


@router.post("/internal/olostep-webhook")
def olostep_webhook(payload: dict, _=Depends(require_internal)) -> dict:
    batch_id = payload.get("batch_id") or (payload.get("data") or {}).get("id") or payload.get("id")
    if batch_id and redis_client.set(f"webhook:{batch_id}", 1, nx=True, ex=86400):
        from app.tasks.knowledge import poll_batch
        poll_batch.delay(batch_id, 0)
    return {"ok": True}


@router.post("/internal/report")
def run_report(_=Depends(require_internal)) -> dict:
    from app.tasks.report import run_all
    return {"task_id": run_all.delay().id}


@router.get("/status")
def status(db: Session = Depends(get_db)) -> dict:
    """Public operational status: services, queues, dataset freshness, throughput."""
    from app.celery_app import celery

    since = datetime.now(timezone.utc) - timedelta(days=1)
    services = health(db)
    try:
        pong = celery.control.ping(timeout=1.0) or []
        workers = sorted(next(iter(p.keys())).split("@")[0] for p in pong)
    except Exception:
        workers = []
    queues = {q: redis_client.llen(q) for q in ("scan", "scan_bulk", "web", "llm")}
    done = db.scalars(select(Scan).where(Scan.status == "done", Scan.finished_at >= since)).all()
    failed = db.scalar(select(func.count()).select_from(Scan).where(Scan.status == "failed", Scan.created_at >= since)) or 0
    secs = sorted((s.stats or {}).get("seconds", 0) for s in done if (s.stats or {}).get("seconds"))
    olostep = db.execute(select(func.count(), func.coalesce(func.sum(ApiUsage.credits), 0))
                         .where(ApiUsage.provider == "olostep", ApiUsage.ts >= since)).one()
    llm_calls = db.scalar(select(func.count()).select_from(ApiUsage).where(ApiUsage.provider != "olostep", ApiUsage.ts >= since)) or 0
    sources = [{"vendor": s.vendor, "platform": s.platform, "title": s.title, "url": s.url, "items": s.item_count,
                "fetched_at": s.fetched_at.isoformat() if s.fetched_at else None,
                "changed_at": s.changed_at.isoformat() if s.changed_at else None, "error": bool(s.last_error)}
               for s in db.scalars(select(Source).order_by(Source.vendor, Source.id))]
    return {
        "services": {"api": "ok", "database": services["database"], "redis": services["redis"]},
        "workers": workers, "queues": queues,
        "scans_24h": {"done": len(done), "failed": failed, "p50_seconds": secs[len(secs) // 2] if secs else None,
                      "p90_seconds": secs[int(len(secs) * 0.9)] if secs else None},
        "olostep_24h": {"calls": olostep[0], "credits": int(olostep[1])}, "llm_calls_24h": llm_calls,
        "sources": sources,
    }

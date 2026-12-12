from datetime import date, datetime, timezone

from html import escape

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.config import settings
from app.models import Deprecation, DeprecationChange, Source

router = APIRouter(prefix="/api", tags=["dataset"])


def dep_out(d: Deprecation) -> dict:
    return {"identifier": d.identifier, "vendor": d.vendor, "platform": d.platform, "kind": d.kind, "status": d.status,
            "behavior": d.behavior, "shutdown_on": d.shutdown_on.isoformat() if d.shutdown_on else None,
            "announced_on": d.announced_on.isoformat() if d.announced_on else None, "replacement": d.replacement,
            "quote": d.quote if d.quote_verified else "", "verified": d.quote_verified, "source_url": d.source_url}


def query_retirements(db: Session, q: str = "", platform: str = "", window: str = "", limit: int = 200) -> list[dict]:
    stmt = select(Deprecation).where(Deprecation.quote_verified.is_(True))
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Deprecation.identifier.ilike(like), Deprecation.replacement.ilike(like)))
    if platform:
        stmt = stmt.where(Deprecation.platform == platform)
    today = datetime.now(timezone.utc).date()
    if window == "upcoming":
        stmt = stmt.where(Deprecation.shutdown_on >= today).order_by(Deprecation.shutdown_on.asc())
    elif window == "past":
        stmt = stmt.where(Deprecation.shutdown_on < today).order_by(Deprecation.shutdown_on.desc())
    else:
        stmt = stmt.order_by(Deprecation.shutdown_on.desc().nullslast())
    return [dep_out(d) for d in db.scalars(stmt.limit(min(limit, 1000)))]


@router.get("/retirements")
def retirements(q: str = "", platform: str = "", window: str = "", limit: int = 200, db: Session = Depends(get_db)) -> list[dict]:
    return query_retirements(db, q, platform, window, limit)


@router.get("/retirements/stats")
def stats(db: Session = Depends(get_db)) -> dict:
    today = datetime.now(timezone.utc).date()
    total = db.scalar(select(func.count()).select_from(Deprecation).where(Deprecation.quote_verified.is_(True))) or 0
    upcoming = db.scalar(select(func.count()).select_from(Deprecation).where(
        Deprecation.quote_verified.is_(True), Deprecation.shutdown_on >= today)) or 0
    platforms = db.execute(select(Deprecation.platform, func.count()).where(Deprecation.quote_verified.is_(True))
                           .group_by(Deprecation.platform).order_by(func.count().desc())).all()
    nxt = db.scalars(select(Deprecation).where(Deprecation.quote_verified.is_(True), Deprecation.shutdown_on >= today)
                     .order_by(Deprecation.shutdown_on.asc()).limit(6)).all()
    srcs = db.scalars(select(Source).order_by(Source.vendor)).all()
    last = max((s.fetched_at for s in srcs if s.fetched_at), default=None)
    return {"total": total, "upcoming": upcoming, "platforms": [{"platform": p, "count": c} for p, c in platforms],
            "next": [dep_out(d) for d in nxt], "sources": len(srcs), "last_refresh": last.isoformat() if last else None}


@router.get("/sources")
def sources(db: Session = Depends(get_db)) -> list[dict]:
    return [{"vendor": s.vendor, "platform": s.platform, "title": s.title, "url": s.url, "items": s.item_count,
             "fetched_at": s.fetched_at.isoformat() if s.fetched_at else None,
             "changed_at": s.changed_at.isoformat() if s.changed_at else None, "error": s.last_error}
            for s in db.scalars(select(Source).order_by(Source.vendor, Source.id))]


@router.get("/report")
def state_of_the_stack() -> dict:
    from app.tasks.report import aggregate
    return aggregate()


def _changes(db: Session, limit: int) -> list[dict]:
    rows = db.scalars(select(DeprecationChange).order_by(DeprecationChange.id.desc()).limit(min(limit, 200))).all()
    return [{"platform": c.platform, "identifier": c.identifier, "change": c.change, "old": c.old_value, "new": c.new_value,
             "source_url": c.source_url, "ts": c.ts.isoformat()} for c in rows]


@router.get("/retirements/changes")
def changes(limit: int = 30, db: Session = Depends(get_db)) -> list[dict]:
    return _changes(db, limit)


@router.get("/retirements/feed.xml")
def feed(db: Session = Depends(get_db)) -> Response:
    items = []
    for c in _changes(db, 50):
        if c["change"] == "added":
            title = f"{c['identifier']} ({c['platform']}) retires {c['new'] or 'soon'}"
        elif c["change"] == "date_changed":
            title = f"{c['identifier']} ({c['platform']}) shutdown moved from {c['old'] or 'unset'} to {c['new']}"
        else:
            title = f"{c['identifier']} ({c['platform']}) is now {c['new']}"
        items.append(f"<item><title>{escape(title)}</title><link>{escape(c['source_url'])}</link>"
                     f"<guid isPermaLink=\"false\">{escape(c['platform'] + ':' + c['identifier'] + ':' + c['ts'])}</guid>"
                     f"<pubDate>{escape(c['ts'])}</pubDate></item>")
    xml = (f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Driftwatch: API retirements</title>'
           f"<link>{escape(settings.app_url)}/retirements</link><description>New and changed retirements of AI models, runtimes "
           f"and CI actions, read daily from vendor pages.</description>{''.join(items)}</channel></rss>")
    return Response(xml, media_type="application/rss+xml")


@router.get("/signals")
def signals(limit: int = 30, db: Session = Depends(get_db)) -> dict:
    """What changed in the outside world: newly exploited CVEs and vendor retirements, newest first."""
    from app.tasks.monitor import recent_signals

    today = date.today()
    soon = db.scalar(select(func.count()).select_from(Deprecation).where(
        Deprecation.quote_verified.is_(True), Deprecation.shutdown_on >= today,
        Deprecation.shutdown_on <= date.fromordinal(today.toordinal() + 90)))
    upcoming, seen = [], set()
    for d in db.scalars(select(Deprecation).where(Deprecation.quote_verified.is_(True), Deprecation.shutdown_on >= today,
                                                  Deprecation.kind == "model").order_by(Deprecation.shutdown_on).limit(40)):
        if d.identifier in seen:
            continue
        seen.add(d.identifier)
        upcoming.append({"type": "retiring", "id": d.identifier, "vendor": d.vendor, "date": d.shutdown_on.isoformat(),
                         "days": (d.shutdown_on - today).days, "replacement": d.replacement, "url": d.source_url})
        if len(upcoming) >= 8:
            break
    return {"signals": recent_signals(min(max(limit, 1), 100)), "retiring_90d": soon or 0, "upcoming": upcoming}

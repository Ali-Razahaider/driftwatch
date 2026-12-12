"""Signals: the outside world changing under a team's code.

Every hour Marshal checks two feeds for news: CISA's Known Exploited Vulnerabilities catalog and the vendor changes
Herald records (new retirements, moved shutdown dates). Anything new is kept as a signal, and every monitored repo is
re-scanned right away, so a team hears about a newly exploited CVE or a retirement within the hour instead of at the
next daily run. Alerts still go out only for findings that are new to that repo.
"""

import json
import logging
from datetime import datetime, timezone

from sqlalchemy import select

from app.celery_app import celery
from app.db import session_scope
from app.infra import r
from app.models import DeprecationChange, Repo, Watch
from app.scanner.vulns import KEV_URL, http

log = logging.getLogger(__name__)
SIGNALS = "monitor:signals"
KEV_SEEN = "monitor:kev_seen"
LAST_CHANGE = "monitor:last_change_id"
KEEP = 200


def _push(signals: list[dict]) -> None:
    if not signals:
        return
    pipe = r.pipeline()
    for s in signals:
        pipe.lpush(SIGNALS, json.dumps(s, default=str))
    pipe.ltrim(SIGNALS, 0, KEEP - 1)
    pipe.execute()


def recent_signals(limit: int = 30) -> list[dict]:
    return [json.loads(x) for x in r.lrange(SIGNALS, 0, max(0, limit - 1))]


def _kev_news(now: str) -> list[dict]:
    data = http().get(KEV_URL, timeout=60).json().get("vulnerabilities", [])
    ids = {v["cveID"] for v in data}
    first_run = not r.exists(KEV_SEEN)
    seen = set() if first_run else {x.decode() if isinstance(x, bytes) else x for x in r.smembers(KEV_SEEN)}
    r.sadd(KEV_SEEN, *ids) if ids else None
    if first_run:
        # seed with the last few additions so the feed isn't empty, without treating the whole catalog as news
        newest = sorted(data, key=lambda v: v.get("dateAdded") or "", reverse=True)[:8]
        return [dict(_kev_signal(v, v.get("dateAdded")), seed=True) for v in reversed(newest)]
    return [_kev_signal(v, now) for v in data if v["cveID"] not in seen]


def _kev_signal(v: dict, at) -> dict:
    return {"type": "exploited", "id": v["cveID"], "title": v.get("vulnerabilityName") or v["cveID"],
            "vendor": v.get("vendorProject", ""), "product": v.get("product", ""), "at": at,
            "ransomware": v.get("knownRansomwareCampaignUse") == "Known",
            "url": f"https://nvd.nist.gov/vuln/detail/{v['cveID']}"}


def _vendor_news() -> list[dict]:
    last = int(r.get(LAST_CHANGE) or 0)
    with session_scope() as db:
        rows = db.scalars(select(DeprecationChange).where(DeprecationChange.id > last).order_by(DeprecationChange.id)).all()
        out = [{"type": "retirement", "id": c.identifier, "title": _change_title(c), "vendor": c.platform, "at": c.created_at,
                "url": c.source_url} for c in rows]
        if rows:
            r.set(LAST_CHANGE, rows[-1].id)
    return out


def _change_title(c: DeprecationChange) -> str:
    if c.change == "added":
        return f"{c.identifier} scheduled for shutdown" + (f" on {c.new_value}" if c.new_value else "")
    if c.change == "date_changed":
        return f"{c.identifier} shutdown moved from {c.old_value or 'unset'} to {c.new_value}"
    return f"{c.identifier} is now {c.new_value}"


@celery.task(name="monitor.check_signals")
def check_signals() -> dict:
    from app.tasks.scan import create_scan

    now = datetime.now(timezone.utc).isoformat()
    news: list[dict] = []
    try:
        news += _kev_news(now)
    except Exception:
        log.warning("KEV check failed", exc_info=True)
    news += _vendor_news()
    _push(news)
    rescanned = 0
    if any(not s.get("seed") for s in news):
        r.delete("cache:kev:v1")  # scans should see the new catalog immediately
        with session_scope() as db:
            repo_ids = {w.repo_id for w in db.scalars(select(Watch).where(Watch.active.is_(True)))}
            names = [(db.get(Repo, i).display_name or db.get(Repo, i).full_name) for i in repo_ids]
        for n in names:
            create_scan(n, trigger="watch", reuse_minutes=0)
            rescanned += 1
    return {"signals": len(news), "rescanned": rescanned}

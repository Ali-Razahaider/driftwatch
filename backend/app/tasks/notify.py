"""Watches: daily re-scan, diff against the previous scan, deliver only what's new."""

import hashlib
import hmac
import json
import logging
from datetime import datetime, timezone

import httpx
from sqlalchemy import select

from app.celery_app import celery
from app.config import settings
from app.db import session_scope
from app.infra import r
from app.models import Finding, Repo, Scan, Watch

log = logging.getLogger(__name__)


@celery.task(name="notify.run_watches")
def run_watches() -> dict:
    from app.tasks.scan import create_scan

    with session_scope() as db:
        repos = {w.repo_id for w in db.scalars(select(Watch).where(Watch.active.is_(True)))}
        names = [db.get(Repo, rid).display_name or db.get(Repo, rid).full_name for rid in repos]
    for n in names:
        create_scan(n, trigger="watch", reuse_minutes=0)
    return {"repos": len(names)}


def _new_findings(db, scan: Scan) -> list[Finding]:
    prev = db.scalar(select(Scan).where(Scan.repo_id == scan.repo_id, Scan.status == "done", Scan.id < scan.id)
                     .order_by(Scan.id.desc()))
    current = db.scalars(select(Finding).where(Finding.scan_id == scan.id)).all()
    if not prev:
        return [f for f in current if f.severity in ("critical", "high")]
    old = {f.fingerprint for f in db.scalars(select(Finding).where(Finding.scan_id == prev.id))}
    return [f for f in current if f.fingerprint not in old and f.severity in ("critical", "high", "medium")]


def payload_for(scan: Scan, repo: Repo, findings: list[Finding]) -> dict:
    return {
        "event": "driftwatch.new_findings", "repo": repo.display_name or repo.full_name, "scan_id": scan.public_id,
        "report_url": f"{settings.app_url}/scan/{scan.public_id}", "summary": scan.summary,
        "findings": [{"category": f.category, "state": f.state, "severity": f.severity, "title": f.title, "fix": f.fix,
                      "deadline": f.deadline.isoformat() if f.deadline else None,
                      "locations": [f"{l['path']}:{l['line']}" for l in (f.locations or [])[:3]], "source": f.source_url}
                     for f in findings[:20]],
    }


def gchat_card(p: dict) -> dict:
    lines = "\n".join(f"• <b>{f['title']}</b>" + (f"<br>{f['fix']}" if f["fix"] else "") for f in p["findings"][:8])
    return {"text": f"Driftwatch: {len(p['findings'])} new finding(s) in {p['repo']}",
            "cardsV2": [{"cardId": "driftwatch", "card": {
                "header": {"title": f"Driftwatch · {p['repo']}", "subtitle": p["summary"].get("headline", "")},
                "sections": [{"widgets": [{"textParagraph": {"text": lines or "No details"}},
                                          {"buttonList": {"buttons": [{"text": "Open report", "onClick": {"openLink": {"url": p["report_url"]}}}]}}]}]}}]}


def _record(watch: Watch, p: dict) -> None:
    """Every alert is kept (in Redis, last 50 per watch) so the Monitor page can show it, whatever the channel."""
    item = {"at": datetime.now(timezone.utc).isoformat(), "headline": (p.get("summary") or {}).get("headline", ""),
            "scan_id": p.get("scan_id"), "event": p.get("event"),
            "findings": [{"title": f["title"], "state": f["state"], "severity": f["severity"]} for f in p.get("findings", [])[:8]]}
    r.lpush(f"watch:alerts:{watch.id}", json.dumps(item))
    r.ltrim(f"watch:alerts:{watch.id}", 0, 49)


def alerts_for(watch_id: int, limit: int = 5) -> list[dict]:
    return [json.loads(x) for x in r.lrange(f"watch:alerts:{watch_id}", 0, max(0, limit - 1))]


def deliver(watch: Watch, p: dict) -> None:
    _record(watch, p)
    if watch.channel == "app":
        return
    if watch.channel == "gchat":
        body = gchat_card(p)
        headers = {"Content-Type": "application/json"}
    elif watch.channel == "slack":
        text = f"*Driftwatch · {p['repo']}*: {p['summary'].get('headline', '')}\n" + "\n".join(
            f"• {f['title']}" for f in p["findings"][:10]) + f"\n<{p['report_url']}|Open report>"
        body, headers = {"text": text}, {"Content-Type": "application/json"}
    else:
        body = p
        raw = json.dumps(body, sort_keys=True).encode()
        sig = hmac.new(watch.secret.encode(), raw, hashlib.sha256).hexdigest()
        headers = {"Content-Type": "application/json", "X-Driftwatch-Signature": f"sha256={sig}", "X-Driftwatch-Event": p["event"]}
        resp = httpx.post(watch.target_url, content=raw, headers=headers, timeout=15)
        resp.raise_for_status()
        return
    resp = httpx.post(watch.target_url, json=body, headers=headers, timeout=15)
    resp.raise_for_status()


@celery.task(name="notify.after_watch_scan", bind=True, max_retries=3, default_retry_delay=300)
def after_watch_scan(self, scan_id: int) -> dict:
    with session_scope() as db:
        scan = db.get(Scan, scan_id)
        repo = db.get(Repo, scan.repo_id)
        fresh = _new_findings(db, scan)
        watches = db.scalars(select(Watch).where(Watch.repo_id == repo.id, Watch.active.is_(True))).all()
        if not fresh:
            for w in watches:
                w.last_scan_id = scan_id
            return {"new": 0}
        p = payload_for(scan, repo, fresh)
        sent = 0
        for w in watches:
            try:
                deliver(w, p)
                w.deliveries += 1
                w.last_notified_at, w.last_error = datetime.now(timezone.utc), None
                sent += 1
            except Exception as exc:
                w.last_error = str(exc)[:300]
            w.last_scan_id = scan_id
    return {"new": len(fresh), "sent": sent}


def test_delivery(watch_id: int) -> None:
    with session_scope() as db:
        w = db.get(Watch, watch_id)
        repo = db.get(Repo, w.repo_id)
        p = {"event": "driftwatch.test", "repo": repo.display_name or repo.full_name, "scan_id": None,
             "report_url": settings.app_url, "summary": {"headline": "Test notification: your watch is connected"},
             "findings": []}
        deliver(w, p)

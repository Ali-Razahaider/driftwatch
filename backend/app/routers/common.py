import hashlib
from datetime import datetime, timezone

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.infra import r as redis_client
from app.models import ApiKey, Finding, Repo, Scan


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return (fwd.split(",")[0].strip() if fwd else "") or (request.client.host if request.client else "unknown")


def throttle(bucket: str, limit: int, window_s: int = 3600) -> None:
    key = f"throttle:{bucket}"
    n = redis_client.incr(key)
    if n == 1:
        redis_client.expire(key, window_s)
    if n > limit:
        raise HTTPException(429, "Too many requests. Please slow down and try again later.")


def hash_key(raw: str) -> str:
    return hashlib.sha256((settings.api_key_pepper + raw).encode()).hexdigest()


def api_key(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> ApiKey:
    raw = authorization.removeprefix("Bearer ").strip()
    if not raw.startswith("dfs_") or len(raw) < 20:
        raise HTTPException(401, "Missing or invalid API key. Send 'Authorization: Bearer dfs_...'.")
    key = db.scalar(select(ApiKey).where(ApiKey.prefix == raw[:12], ApiKey.active.is_(True)))
    if not key or key.key_hash != hash_key(raw):
        raise HTTPException(401, "Invalid API key")
    throttle(f"key:{key.id}", 600, 3600)
    key.last_used_at = datetime.now(timezone.utc)
    db.commit()
    return key


def finding_out(f: Finding) -> dict:
    return {"id": f.id, "category": f.category, "state": f.state, "severity": f.severity, "title": f.title,
            "identifier": f.identifier, "vendor": f.vendor, "deadline": f.deadline.isoformat() if f.deadline else None,
            "fix": f.fix, "quote": f.quote, "source_url": f.source_url, "locations": f.locations or [],
            "details": f.details or {}}


def scan_out(db: Session, s: Scan, with_findings: bool = True) -> dict:
    repo = db.get(Repo, s.repo_id)
    out = {"id": s.public_id, "status": s.status, "stage": s.stage, "error": s.error, "trigger": s.trigger,
           "repo": {"full_name": repo.display_name or repo.full_name, "stars": repo.stars, "description": repo.description,
                    "url": f"https://github.com/{repo.display_name or repo.full_name}"},
           "commit_sha": s.commit_sha, "ref": s.ref, "summary": s.summary or {}, "stats": s.stats or {},
           "created_at": s.created_at.isoformat() if s.created_at else None,
           "finished_at": s.finished_at.isoformat() if s.finished_at else None,
           "report_url": f"{settings.app_url}/scan/{s.public_id}"}
    if s.status == "queued":
        from sqlalchemy import func
        out["queue_ahead"] = db.scalar(select(func.count()).select_from(Scan).where(Scan.status == "queued", Scan.id < s.id,
                                                                 Scan.trigger.notin_(("report", "watch")))) or 0
    if with_findings:
        rows = db.scalars(select(Finding).where(Finding.scan_id == s.id).order_by(Finding.rank.desc(), Finding.id)).all()
        prev = db.scalar(select(Scan).where(Scan.repo_id == s.repo_id, Scan.status == "done", Scan.id < s.id)
                         .order_by(Scan.id.desc())) if s.status == "done" else None
        old = set(db.scalars(select(Finding.fingerprint).where(Finding.scan_id == prev.id))) if prev else None
        out["previous_scan"] = {"id": prev.public_id, "finished_at": prev.finished_at.isoformat() if prev.finished_at else None,
                                "grade": (prev.summary or {}).get("grade")} if prev else None
        out["findings"] = [dict(finding_out(f), is_new=old is not None and f.fingerprint not in old) for f in rows]
        if old is not None:
            current = {f.fingerprint for f in rows}
            out["diff"] = {"new": sum(1 for f in rows if f.fingerprint not in old), "resolved": len(old - current)}
    return out

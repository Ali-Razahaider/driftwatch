"""Developer platform: API keys, v1 API, watches."""

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import iterate_in_threadpool
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import ApiKey, Repo, Scan, Watch
from app.routers.chat import COOKIE, ChatIn, stream_turn
from app.routers.common import api_key, client_ip, hash_key, scan_out, throttle
from app.routers.dataset import query_retirements
from app.scanner.repo import RepoError, parse_repo
from app.tasks.scan import create_scan

router = APIRouter(tags=["developer"])


class KeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr


@router.post("/api/keys")
def create_key(body: KeyIn, request: Request, db: Session = Depends(get_db)) -> dict:
    throttle(f"keys-ip:{client_ip(request)}", 5)
    raw = "dfs_" + secrets.token_urlsafe(30).replace("-", "a").replace("_", "b")
    key = ApiKey(prefix=raw[:12], key_hash=hash_key(raw), name=body.name, email=str(body.email))
    db.add(key)
    db.commit()
    return {"api_key": raw, "prefix": key.prefix, "note": "Store this key now; it is shown only once."}


# ---------------------------------------------------------------- v1 (API key)


class ScanIn(BaseModel):
    repo: str = Field(min_length=3, max_length=300)


@router.post("/api/v1/scans")
def v1_scan(body: ScanIn, key: ApiKey = Depends(api_key), db: Session = Depends(get_db)) -> dict:
    try:
        ref = parse_repo(body.repo)
    except RepoError as exc:
        raise HTTPException(422, str(exc))
    scan = create_scan(ref.full_name, ref=ref.ref, trigger="api", api_key_id=key.id)
    k = db.get(ApiKey, key.id)
    k.scans_count += 1
    db.commit()
    return {"id": scan.public_id, "status": scan.status, "status_url": f"/api/v1/scans/{scan.public_id}"}


@router.get("/api/v1/scans/{public_id}")
def v1_get_scan(public_id: str, key: ApiKey = Depends(api_key), db: Session = Depends(get_db)) -> dict:
    s = db.scalar(select(Scan).where(Scan.public_id == public_id))
    if not s:
        raise HTTPException(404, "Scan not found")
    return scan_out(db, s)


@router.get("/api/v1/retirements")
def v1_retirements(q: str = "", platform: str = "", window: str = "", limit: int = 500,
                   key: ApiKey = Depends(api_key), db: Session = Depends(get_db)) -> list[dict]:
    return query_retirements(db, q, platform, window, limit)


@router.post("/api/v1/chat")
def v1_chat(body: ChatIn, key: ApiKey = Depends(api_key)):
    return StreamingResponse(iterate_in_threadpool(stream_turn(f"key:{key.prefix}", body)), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------------------------------------------------------------- watches


class WatchIn(BaseModel):
    repo: str = Field(min_length=3, max_length=300)
    channel: str = Field(pattern="^(app|webhook|gchat|slack)$")
    url: str = Field(default="", max_length=1000)


def _validate_target(channel: str, url: str) -> None:
    if channel == "app":
        return
    if not url.startswith("https://"):
        raise HTTPException(422, "The destination URL must start with https://")
    if channel == "gchat" and not url.startswith("https://chat.googleapis.com/"):
        raise HTTPException(422, "Google Chat webhooks start with https://chat.googleapis.com/")
    if channel == "slack" and not url.startswith("https://hooks.slack.com/"):
        raise HTTPException(422, "Slack webhooks start with https://hooks.slack.com/")


def _create_watch(db: Session, body: WatchIn, key_id: int | None, owner: str = "") -> dict:
    try:
        ref = parse_repo(body.repo)
    except RepoError as exc:
        raise HTTPException(422, str(exc))
    _validate_target(body.channel, body.url)
    repo = db.scalar(select(Repo).where(Repo.full_name == ref.full_name.lower()))
    if not repo:
        repo = Repo(full_name=ref.full_name.lower(), display_name=ref.full_name)
        db.add(repo)
        db.flush()
    w = Watch(public_id=secrets.token_urlsafe(8)[:10], repo_id=repo.id, channel=body.channel, target_url=body.url,
              secret=secrets.token_hex(24), api_key_id=key_id, owner=owner, last_scan_id=repo.latest_scan_id)
    db.add(w)
    db.commit()
    return {"id": w.public_id, "repo": repo.display_name or repo.full_name, "channel": w.channel,
            "signing_secret": w.secret if w.channel == "webhook" else None,
            "note": "Driftwatch re-scans this repo daily and notifies you only about new findings."}


@router.post("/api/watches")
def create_watch(body: WatchIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    throttle(f"watch-ip:{client_ip(request)}", 10)
    owner = request.cookies.get(COOKIE) or secrets.token_urlsafe(12)
    if not request.cookies.get(COOKIE):
        response.set_cookie(COOKIE, owner, max_age=3600 * 24 * 365, httponly=True, samesite="lax")
    out = _create_watch(db, body, None, owner)
    from app.tasks.notify import test_delivery
    w = db.scalar(select(Watch).where(Watch.public_id == out["id"]))
    try:
        test_delivery(w.id)
        out["test"] = "delivered"
        if w.channel == "app":
            # first look: run a fresh scan so the watch starts from today's state
            from app.tasks.scan import create_scan
            create_scan(out["repo"], trigger="watch", reuse_minutes=0)
    except Exception as exc:
        out["test"] = f"failed: {str(exc)[:160]}"
    return out


@router.post("/api/v1/watches")
def v1_create_watch(body: WatchIn, key: ApiKey = Depends(api_key), db: Session = Depends(get_db)) -> dict:
    return _create_watch(db, body, key.id)


@router.delete("/api/v1/watches/{public_id}")
def v1_delete_watch(public_id: str, key: ApiKey = Depends(api_key), db: Session = Depends(get_db)) -> dict:
    w = db.scalar(select(Watch).where(Watch.public_id == public_id, Watch.api_key_id == key.id))
    if not w:
        raise HTTPException(404, "Watch not found")
    w.active = False
    db.commit()
    return {"ok": True}


def recent_alerts(watch_id: int, limit: int = 5) -> list[dict]:
    from app.tasks.notify import alerts_for

    return alerts_for(watch_id, limit)


def _mask(url: str) -> str:
    return url[:36] + "…" if len(url) > 40 else url


@router.get("/api/watches")
def my_watches(request: Request, db: Session = Depends(get_db)) -> list[dict]:
    owner = request.cookies.get(COOKIE)
    if not owner:
        return []
    out = []
    for w in db.scalars(select(Watch).where(Watch.owner == owner, Watch.active.is_(True)).order_by(Watch.id.desc())):
        repo = db.get(Repo, w.repo_id)
        s = db.get(Scan, repo.latest_scan_id) if repo.latest_scan_id else None
        out.append({"id": w.public_id, "repo": repo.display_name or repo.full_name, "channel": w.channel, "target": _mask(w.target_url),
                    "deliveries": w.deliveries, "last_notified_at": w.last_notified_at.isoformat() if w.last_notified_at else None,
                    "last_error": w.last_error, "created_at": w.created_at.isoformat(), "alerts": recent_alerts(w.id, 5),
                    "latest": {"id": s.public_id, "grade": (s.summary or {}).get("grade"), "headline": (s.summary or {}).get("headline"),
                               "finished_at": s.finished_at.isoformat() if s.finished_at else None} if s and s.status == "done" else None})
    return out


@router.delete("/api/watches/{public_id}")
def stop_watch(public_id: str, request: Request, db: Session = Depends(get_db)) -> dict:
    w = db.scalar(select(Watch).where(Watch.public_id == public_id, Watch.owner == (request.cookies.get(COOKIE) or "-")))
    if not w:
        raise HTTPException(404, "Watch not found")
    w.active = False
    db.commit()
    return {"ok": True}

import json
from html import escape

import redis.asyncio as aioredis
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import SessionLocal, get_db
from app.models import Repo, Scan, ScanEvent
from app.routers.common import client_ip, scan_out, throttle
from app.scanner.repo import RepoError, parse_repo
from app.tasks.scan import create_scan

router = APIRouter(prefix="/api", tags=["scans"])


class ScanIn(BaseModel):
    repo: str = Field(min_length=3, max_length=300)
    fresh: bool = False  # skip the 10-minute reuse window (re-scan button)


@router.post("/scans")
def start_scan(body: ScanIn, request: Request) -> dict:
    try:
        ref = parse_repo(body.repo)
    except RepoError as exc:
        raise HTTPException(422, str(exc))
    throttle(f"scan-ip:{client_ip(request)}", settings.scans_per_hour_per_ip)
    scan = create_scan(ref.full_name, ref=ref.ref, trigger="web", reuse_minutes=0 if body.fresh else 10)
    return {"id": scan.public_id, "status": scan.status}


@router.get("/scans/recent")
def recent(db: Session = Depends(get_db), limit: int = 12) -> list[dict]:
    rows = db.scalars(select(Scan).where(Scan.status == "done", Scan.trigger.in_(("web", "report", "api")))
                      .order_by(Scan.id.desc()).limit(80)).all()
    seen, out = set(), []
    for s in rows:
        if s.repo_id in seen:
            continue
        seen.add(s.repo_id)
        out.append(scan_out(db, s, with_findings=False))
        if len(out) >= min(limit, 30):
            break
    return out


@router.get("/scans/{public_id}")
def get_scan(public_id: str, db: Session = Depends(get_db)) -> dict:
    s = db.scalar(select(Scan).where(Scan.public_id == public_id))
    if not s:
        raise HTTPException(404, "Scan not found")
    return scan_out(db, s)


@router.get("/repos/{owner}/{name}")
def latest_for_repo(owner: str, name: str, db: Session = Depends(get_db)) -> dict:
    repo = db.scalar(select(Repo).where(Repo.full_name == f"{owner}/{name}".lower()))
    if not repo or not repo.latest_scan_id:
        raise HTTPException(404, "Not scanned yet")
    return scan_out(db, db.get(Scan, repo.latest_scan_id))


def _history(scan_id: int, after: int) -> tuple[list[dict], str]:
    with SessionLocal() as db:
        s = db.get(Scan, scan_id)
        evs = db.scalars(select(ScanEvent).where(ScanEvent.scan_id == scan_id, ScanEvent.id > after).order_by(ScanEvent.id)).all()
        return ([{"id": e.id, "agent": e.agent, "level": e.level, "message": e.message, "data": e.data,
                  "ts": e.ts.isoformat()} for e in evs], s.status if s else "failed")


@router.get("/scans/{public_id}/events")
async def events(public_id: str, request: Request):
    with SessionLocal() as db:
        s = db.scalar(select(Scan).where(Scan.public_id == public_id))
        if not s:
            raise HTTPException(404, "Scan not found")
        scan_id = s.id
    last_id = int(request.headers.get("last-event-id") or 0)

    async def gen():
        nonlocal last_id
        client = aioredis.from_url(settings.redis_url, decode_responses=True)
        pubsub = client.pubsub()
        await pubsub.subscribe(f"scan:{scan_id}")
        try:
            history, status = await run_in_threadpool(_history, scan_id, last_id)
            for ev in history:
                last_id = ev["id"]
                yield f"id: {ev['id']}\nevent: progress\ndata: {json.dumps(ev)}\n\n"
            if status in ("done", "failed"):
                yield f"event: end\ndata: {json.dumps({'status': status})}\n\n"
                return
            idle = 0
            while True:
                if await request.is_disconnected():
                    return
                msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=5)
                if msg is None:
                    idle += 1
                    yield ": keep-alive\n\n"
                    history, status = await run_in_threadpool(_history, scan_id, last_id)
                    for ev in history:
                        last_id = ev["id"]
                        yield f"id: {ev['id']}\nevent: progress\ndata: {json.dumps(ev)}\n\n"
                    if status in ("done", "failed") or idle > 400:
                        yield f"event: end\ndata: {json.dumps({'status': status})}\n\n"
                        return
                    continue
                ev = json.loads(msg["data"])
                if ev.get("id") and ev["id"] <= last_id:
                    continue
                last_id = ev.get("id") or last_id
                yield f"id: {last_id}\nevent: progress\ndata: {json.dumps(ev)}\n\n"
                if ev.get("agent") == "Verdict" or ev.get("level") == "error":
                    _, status = await run_in_threadpool(_history, scan_id, last_id)
                    if status in ("done", "failed"):
                        yield f"event: end\ndata: {json.dumps({'status': status})}\n\n"
                        return
        finally:
            await pubsub.unsubscribe()
            await pubsub.aclose()
            await client.aclose()

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------------------------------------------------------------- README badge

BADGE_COLORS = {"A": "#2f8f5b", "B": "#5b9a3a", "C": "#c08a12", "D": "#d0661c", "F": "#c8342b"}


def _badge(label: str, value: str, color: str) -> str:
    lw, vw = 7 * len(label) + 12, 7 * len(value) + 12
    w = lw + vw
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="20" role="img" aria-label="{escape(label)}: {escape(value)}">
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="{w}" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="{lw}" height="20" fill="#24292f"/><rect x="{lw}" width="{vw}" height="20" fill="{color}"/><rect width="{w}" height="20" fill="url(#s)"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="{lw / 2}" y="14">{escape(label)}</text><text x="{lw + vw / 2}" y="14">{escape(value)}</text></g></svg>"""


@router.get("/badge/{owner}/{name}.svg")
def badge(owner: str, name: str, db: Session = Depends(get_db)) -> Response:
    repo = db.scalar(select(Repo).where(Repo.full_name == f"{owner}/{name}".lower()))
    s = db.get(Scan, repo.latest_scan_id) if repo and repo.latest_scan_id else None
    if not s or not s.summary:
        svg = _badge("driftwatch", "not scanned", "#6e7681")
    else:
        sm = s.summary
        bombs = sm.get("exploded", 0) + sm.get("ticking", 0) + sm.get("rerouted", 0)
        value = f"{sm['grade']} · " + ("no time bombs" if bombs == 0 else f"{bombs} time bomb{'s' if bombs != 1 else ''}")
        svg = _badge("driftwatch", value, BADGE_COLORS.get(sm["grade"], "#6e7681"))
    return Response(svg, media_type="image/svg+xml", headers={"Cache-Control": "public, max-age=3600"})


# ---------------------------------------------------------------- Fixer agent


@router.post("/findings/{finding_id}/fix")
def suggest_fix(finding_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    from app.agents import fixer
    from app.models import Finding
    from app.routers.common import finding_out

    f = db.get(Finding, finding_id)
    if not f:
        raise HTTPException(404, "Finding not found")
    cached = (f.details or {}).get("fix_patch")
    if cached:
        return cached
    throttle(f"fix-ip:{client_ip(request)}", 40)
    s = db.get(Scan, f.scan_id)
    repo = db.get(Repo, s.repo_id)
    try:
        result = fixer.propose(finding_out(f), repo.display_name or repo.full_name, s.commit_sha)
    except Exception as exc:
        raise HTTPException(503, f"The fixer couldn't finish ({type(exc).__name__}). Try again in a minute.")
    if result.get("patch"):
        f.details = {**(f.details or {}), "fix_patch": result}
        db.commit()
    return result

import json
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import iterate_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import copilot
from app.db import SessionLocal, get_db
from app.models import Conversation, Message, Scan
from app.routers.common import client_ip, throttle

router = APIRouter(prefix="/api/chat", tags=["chat"])
COOKIE = "dfs_uid"


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: str | None = None
    scan_id: str | None = None  # opened from a report: the agent gets that scan as context
    finding_id: int | None = None  # "Explain" on a finding: the agent gets that finding as context


def owner_id(request: Request) -> str:
    return request.cookies.get(COOKIE) or ""


def stream_turn(owner: str, body: ChatIn):
    """Generator of SSE lines; persists the conversation as it goes."""
    with SessionLocal() as db:
        conv = None
        if body.conversation_id:
            conv = db.scalar(select(Conversation).where(Conversation.public_id == body.conversation_id,
                                                        Conversation.owner == owner))
        context = ""
        scan_db_id = None
        if body.scan_id:
            s = db.scalar(select(Scan).where(Scan.public_id == body.scan_id))
            if s:
                scan_db_id = s.id
                from app.models import Repo
                r = db.get(Repo, s.repo_id)
                context = (f"The user is looking at Driftwatch scan report {s.public_id} for {r.display_name or r.full_name} at commit "
                           f"{s.commit_sha[:7]}. Use get_scan('{s.public_id}') for findings, and search_repo/read_repo_file/"
                           f"list_repo_files with scan_id='{s.public_id}' to read the actual code.")
        if body.finding_id:
            from app.models import Finding
            f = db.get(Finding, body.finding_id)
            if f:
                context += (f" The user is asking about finding #{f.id}: {f.title}. Call get_finding({f.id}) for its code locations, "
                            f"vendor evidence and suggested fix; call suggest_fix({f.id}) if they want the patch.")
        if not conv:
            conv = Conversation(public_id=secrets.token_urlsafe(8)[:10], owner=owner, title=body.message[:80],
                                context_scan_id=scan_db_id)
            db.add(conv)
            db.flush()
        elif conv.context_scan_id and not context:
            s = db.get(Scan, conv.context_scan_id)
            if s:
                context = (f"The user is looking at Driftwatch scan report {s.public_id}. Use get_scan('{s.public_id}') for findings and "
                           f"search_repo/read_repo_file with scan_id='{s.public_id}' to read the code.")
        history = [{"role": m.role, "content": m.content} for m in
                   db.scalars(select(Message).where(Message.conversation_id == conv.id).order_by(Message.id))]
        db.add(Message(conversation_id=conv.id, role="user", content=body.message))
        db.commit()
        conv_id, conv_public = conv.id, conv.public_id
    yield f"event: meta\ndata: {json.dumps({'conversation_id': conv_public})}\n\n"
    text, steps, sources = "", [], []
    try:
        for ev in copilot.run(body.message, history, context=context):
            if ev["type"] == "delta":
                text += ev["text"]
            elif ev["type"] == "step":
                steps.append({"id": ev["id"], "tool": ev["tool"], "label": ev["label"], "status": "running"})
            elif ev["type"] == "step_done":
                for s in steps:
                    if s["id"] == ev["id"]:
                        s.update(status="ok" if ev["ok"] else "error", summary=ev.get("summary", ""), ms=ev.get("ms"))
            elif ev["type"] == "sources":
                sources = ev["sources"]
            elif ev["type"] == "error":
                text = text or ev["message"]
            yield f"event: {ev['type']}\ndata: {json.dumps(ev, default=str)}\n\n"
    finally:
        with SessionLocal() as db:
            db.add(Message(conversation_id=conv_id, role="assistant", content=text, steps=steps, sources=sources))
            db.commit()


@router.post("")
def chat(body: ChatIn, request: Request):
    owner = owner_id(request) or secrets.token_urlsafe(12)
    throttle(f"chat-ip:{client_ip(request)}", 60)
    resp = StreamingResponse(iterate_in_threadpool(stream_turn(owner, body)), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
    if not request.cookies.get(COOKIE):
        resp.set_cookie(COOKIE, owner, max_age=3600 * 24 * 365, httponly=True, samesite="lax")
    return resp


@router.get("/conversations")
def conversations(request: Request, db: Session = Depends(get_db)) -> list[dict]:
    owner = owner_id(request)
    if not owner:
        return []
    rows = db.scalars(select(Conversation).where(Conversation.owner == owner).order_by(Conversation.id.desc()).limit(50))
    return [{"id": c.public_id, "title": c.title, "created_at": c.created_at.isoformat()} for c in rows]


@router.get("/conversations/{public_id}")
def conversation(public_id: str, request: Request, db: Session = Depends(get_db)) -> dict:
    c = db.scalar(select(Conversation).where(Conversation.public_id == public_id, Conversation.owner == owner_id(request)))
    if not c:
        raise HTTPException(404, "Conversation not found")
    msgs = db.scalars(select(Message).where(Message.conversation_id == c.id).order_by(Message.id)).all()
    return {"id": c.public_id, "title": c.title,
            "messages": [{"role": m.role, "content": m.content, "steps": m.steps, "sources": m.sources} for m in msgs]}

"""Scan progress events: persisted (replayable) and published to Redis for live SSE."""

import logging
from datetime import datetime, timezone

from app.db import session_scope
from app.infra import publish
from app.models import ScanEvent

log = logging.getLogger(__name__)


def emit(scan_id: int | None, agent: str, message: str, level: str = "info", **data) -> None:
    if not scan_id:
        log.info("[%s] %s", agent, message)
        return
    try:
        with session_scope() as db:
            ev = ScanEvent(scan_id=scan_id, agent=agent, level=level, message=message, data=data)
            db.add(ev)
            db.flush()
            payload = {"id": ev.id, "scan_id": scan_id, "agent": agent, "level": level, "message": message,
                       "data": data, "ts": datetime.now(timezone.utc).isoformat()}
        publish(f"scan:{scan_id}", payload)
    except Exception:
        log.warning("emit failed", exc_info=True)

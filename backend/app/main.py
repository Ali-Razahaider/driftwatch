import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.routers import chat, dataset, developer, scans, system

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("api")

app = FastAPI(title="Defuse API", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json",
              description="Find the time bombs in a codebase: retired AI models, runtimes and CI actions, plus the "
                          "dependency vulnerabilities that actually matter. Powered by Olostep.")


@app.middleware("http")
async def request_context(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    started = time.monotonic()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("unhandled error rid=%s %s %s", rid, request.method, request.url.path)
        return JSONResponse({"detail": "Internal error", "request_id": rid}, status_code=500)
    response.headers["x-request-id"] = rid
    if not request.url.path.endswith(("/events", "/health")):
        log.info("%s %s %s %dms rid=%s", request.method, request.url.path, response.status_code,
                 (time.monotonic() - started) * 1000, rid)
    return response


for router in (scans.router, dataset.router, chat.router, developer.router, system.router):
    app.include_router(router)

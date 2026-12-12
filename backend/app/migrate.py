"""One-shot schema setup + seed (runs before api/workers start)."""

import logging

from sqlalchemy import text

from app.db import Base, engine
from app import models  # noqa: F401  (registers tables)

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("migrate")


def main() -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
    Base.metadata.create_all(engine)
    from app.tasks.knowledge import seed_sources
    n = seed_sources()
    log.info("schema ready; %d new sources seeded", n)


if __name__ == "__main__":
    main()

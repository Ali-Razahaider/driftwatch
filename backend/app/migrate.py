"""One-shot schema setup + seed (runs before api/workers start)."""

import logging

from sqlalchemy import text

from app.db import Base, engine
from app import models  # noqa: F401  (registers tables)

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("migrate")


# Additive column changes for existing deployments (create_all only creates missing tables).
ADD_COLUMNS = [
    ("watches", "owner", "VARCHAR(64) NOT NULL DEFAULT ''"),
]


def main() -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        for table, column, ddl in ADD_COLUMNS:
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {ddl}"))
    from app.tasks.knowledge import seed_sources
    n = seed_sources()
    log.info("schema ready; %d new sources seeded", n)


if __name__ == "__main__":
    main()

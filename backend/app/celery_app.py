import logging

from celery import Celery
from celery.schedules import crontab
from celery.signals import task_failure

from app.config import settings

celery = Celery("defuse", broker=settings.redis_url, backend=settings.redis_url,
                include=["app.tasks.scan", "app.tasks.knowledge", "app.tasks.notify", "app.tasks.report", "app.tasks.monitor"])

celery.conf.update(
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_track_started=True,
    task_time_limit=30 * 60,
    task_soft_time_limit=25 * 60,
    result_expires=24 * 3600,
    broker_transport_options={"visibility_timeout": 35 * 60},
    result_backend_transport_options={"visibility_timeout": 35 * 60},
    broker_connection_retry_on_startup=True,
    task_default_queue="web",
    task_routes={
        "scan.run": {"queue": "scan"},
        "scan.housekeeping": {"queue": "scan"},
        "knowledge.extract_source": {"queue": "llm"},
        "knowledge.*": {"queue": "web"},
        "notify.*": {"queue": "web"},
        "monitor.*": {"queue": "web"},
        "report.*": {"queue": "web"},
    },
    timezone="UTC",
    enable_utc=True,
    beat_schedule={
        "dataset-refresh-daily": {"task": "knowledge.refresh_batch", "schedule": crontab(hour=3, minute=0)},
        "watches-daily": {"task": "notify.run_watches", "schedule": crontab(hour=4, minute=0)},
        "housekeeping": {"task": "scan.housekeeping", "schedule": crontab(minute="*/10")},
        "signals-hourly": {"task": "monitor.check_signals", "schedule": crontab(minute=17)},
        "report-weekly": {"task": "report.run_all", "schedule": crontab(hour=5, minute=0, day_of_week="mon")},
    },
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@task_failure.connect
def _record_failure(sender=None, task_id=None, exception=None, args=None, kwargs=None, **_):
    try:
        from app.db import session_scope
        from app.models import FailedTask

        with session_scope() as db:
            db.add(FailedTask(task=getattr(sender, "name", "unknown"), args={"args": list(args or []), "kwargs": kwargs or {}},
                              error=repr(exception)[:4000]))
    except Exception:
        logging.getLogger(__name__).warning("could not record failed task", exc_info=True)

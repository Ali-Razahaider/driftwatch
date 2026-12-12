from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


# ---------------------------------------------------------------- knowledge base (the dataset)


class Source(TimestampMixin, Base):
    """A vendor page the Librarian agent reads (deprecation tables, retirement schedules, changelogs)."""

    __tablename__ = "sources"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vendor: Mapped[str] = mapped_column(String(60), index=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    url: Mapped[str] = mapped_column(Text, unique=True)
    parser: Mapped[str] = mapped_column(String(40), default="llm")  # llm | lambda_table | static
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    content_hash: Mapped[str | None] = mapped_column(String(64))
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    item_count: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
    monitor_id: Mapped[str | None] = mapped_column(String(80))  # Olostep monitor, when configured
    platform: Mapped[str] = mapped_column(String(60), default="")
    snapshot: Mapped[str | None] = mapped_column(Text)  # last fetched markdown (diff + re-extraction)


class Deprecation(TimestampMixin, Base):
    """One retiring thing a developer literally writes in code: a model ID, runtime, action ref, API version."""

    __tablename__ = "deprecations"
    __table_args__ = (UniqueConstraint("platform", "identifier", name="uq_dep_platform_ident"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vendor: Mapped[str] = mapped_column(String(60), index=True)  # openai | anthropic | google | aws | github | ...
    platform: Mapped[str] = mapped_column(String(60), index=True)  # openai | anthropic | gemini-api | vertex-ai | aws-lambda | github-actions
    identifier: Mapped[str] = mapped_column(String(200), index=True)
    kind: Mapped[str] = mapped_column(String(30), default="model")  # model | runtime | action | api_version | endpoint | sdk_symbol
    status: Mapped[str] = mapped_column(String(30), default="deprecated")  # deprecated | shutdown_scheduled | shut_down
    behavior: Mapped[str] = mapped_column(String(30), default="error")  # error | reroute | unsupported | warn
    announced_on: Mapped[date | None] = mapped_column(Date)
    shutdown_on: Mapped[date | None] = mapped_column(Date, index=True)
    replacement: Mapped[str] = mapped_column(Text, default="")
    quote: Mapped[str] = mapped_column(Text, default="")
    quote_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    source_id: Mapped[int | None] = mapped_column(ForeignKey("sources.id", ondelete="SET NULL"))
    source_url: Mapped[str] = mapped_column(Text, default="")
    match_regex: Mapped[str | None] = mapped_column(Text)  # optional custom pattern (actions, runtimes)
    first_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Advisory(TimestampMixin, Base):
    """Cached OSV advisory + the Analyst agent's reading of it (vulnerable symbols, conditions)."""

    __tablename__ = "advisories"
    id: Mapped[str] = mapped_column(String(80), primary_key=True)  # GHSA-... / PYSEC-... / GO-...
    aliases: Mapped[list] = mapped_column(JSONB, default=list)
    summary: Mapped[str] = mapped_column(Text, default="")
    severity: Mapped[str] = mapped_column(String(20), default="")  # CRITICAL | HIGH | MODERATE | LOW | ""
    cvss: Mapped[float | None] = mapped_column(Float)
    raw: Mapped[dict] = mapped_column(JSONB, default=dict)
    analysis: Mapped[dict | None] = mapped_column(JSONB)  # {symbols:[...], modules:[...], conditions, plain_summary, quote, source_url}
    analyzed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# ---------------------------------------------------------------- scans


class Repo(TimestampMixin, Base):
    __tablename__ = "repos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(200), unique=True)  # owner/name, lowercased
    display_name: Mapped[str] = mapped_column(String(200), default="")
    stars: Mapped[int] = mapped_column(Integer, default=0)
    description: Mapped[str] = mapped_column(Text, default="")
    default_branch: Mapped[str] = mapped_column(String(200), default="main")
    latest_scan_id: Mapped[int | None] = mapped_column(Integer)


class Scan(TimestampMixin, Base):
    __tablename__ = "scans"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    public_id: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    repo_id: Mapped[int] = mapped_column(ForeignKey("repos.id", ondelete="CASCADE"), index=True)
    ref: Mapped[str] = mapped_column(String(200), default="")
    commit_sha: Mapped[str] = mapped_column(String(64), default="")
    trigger: Mapped[str] = mapped_column(String(20), default="web")  # web | api | watch | report
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)  # queued | running | done | failed
    stage: Mapped[str] = mapped_column(String(40), default="")
    error: Mapped[str | None] = mapped_column(Text)
    stats: Mapped[dict] = mapped_column(JSONB, default=dict)  # files, manifests, packages, ...
    summary: Mapped[dict] = mapped_column(JSONB, default=dict)  # grade, counts, next_bomb, ...
    api_key_id: Mapped[int | None] = mapped_column(ForeignKey("api_keys.id", ondelete="SET NULL"))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Finding(Base):
    __tablename__ = "findings"
    __table_args__ = (Index("ix_findings_scan_cat", "scan_id", "category"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    scan_id: Mapped[int] = mapped_column(ForeignKey("scans.id", ondelete="CASCADE"))
    category: Mapped[str] = mapped_column(String(20))  # break | security
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)  # stable across scans (for "new since last scan")
    # break: deprecation hits. security: vulnerable packages
    state: Mapped[str] = mapped_column(String(20))  # break: exploded|ticking|rerouted|deprecated  security: exploited|reachable|imported|unused|dev_only
    severity: Mapped[str] = mapped_column(String(20), default="")  # critical|high|medium|low
    title: Mapped[str] = mapped_column(Text, default="")
    identifier: Mapped[str] = mapped_column(String(300), default="")  # model id / package@version
    vendor: Mapped[str] = mapped_column(String(60), default="")  # platform or ecosystem
    deadline: Mapped[date | None] = mapped_column(Date)
    fix: Mapped[str] = mapped_column(Text, default="")
    quote: Mapped[str] = mapped_column(Text, default="")
    source_url: Mapped[str] = mapped_column(Text, default="")
    locations: Mapped[list] = mapped_column(JSONB, default=list)  # [{path, line, code}]
    details: Mapped[dict] = mapped_column(JSONB, default=dict)
    rank: Mapped[int] = mapped_column(Integer, default=0)


class ScanEvent(Base):
    __tablename__ = "scan_events"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    scan_id: Mapped[int] = mapped_column(ForeignKey("scans.id", ondelete="CASCADE"), index=True)
    agent: Mapped[str] = mapped_column(String(40), default="system")
    level: Mapped[str] = mapped_column(String(10), default="info")
    message: Mapped[str] = mapped_column(Text, default="")
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ---------------------------------------------------------------- developer platform


class ApiKey(TimestampMixin, Base):
    __tablename__ = "api_keys"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prefix: Mapped[str] = mapped_column(String(16), unique=True)
    key_hash: Mapped[str] = mapped_column(String(128))
    name: Mapped[str] = mapped_column(String(120), default="")
    email: Mapped[str] = mapped_column(String(200), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    scans_count: Mapped[int] = mapped_column(Integer, default=0)


class Watch(TimestampMixin, Base):
    """Re-scan a repo daily and notify when something new appears."""

    __tablename__ = "watches"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    public_id: Mapped[str] = mapped_column(String(16), unique=True)
    repo_id: Mapped[int] = mapped_column(ForeignKey("repos.id", ondelete="CASCADE"), index=True)
    channel: Mapped[str] = mapped_column(String(20))  # webhook | gchat | slack
    target_url: Mapped[str] = mapped_column(Text)
    secret: Mapped[str] = mapped_column(String(64), default="")  # HMAC for webhook signatures
    api_key_id: Mapped[int | None] = mapped_column(ForeignKey("api_keys.id", ondelete="SET NULL"))
    owner: Mapped[str] = mapped_column(String(64), default="", index=True)  # browser id (cookie) for the web UI
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_scan_id: Mapped[int | None] = mapped_column(Integer)
    last_notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deliveries: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)


# ---------------------------------------------------------------- ops


class ApiUsage(Base):
    """Ledger of every external call: Olostep credits and LLM calls."""

    __tablename__ = "api_usage"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    provider: Mapped[str] = mapped_column(String(20), index=True)
    endpoint: Mapped[str] = mapped_column(String(120), default="")
    target: Mapped[str] = mapped_column(Text, default="")
    credits: Mapped[int] = mapped_column(Integer, default=0)
    ok: Mapped[bool] = mapped_column(Boolean, default=True)
    ms: Mapped[int] = mapped_column(Integer, default=0)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class FailedTask(Base):
    __tablename__ = "failed_tasks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    task: Mapped[str] = mapped_column(String(200))
    args: Mapped[dict] = mapped_column(JSONB, default=dict)
    error: Mapped[str] = mapped_column(Text, default="")
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ---------------------------------------------------------------- copilot chat


class Conversation(TimestampMixin, Base):
    __tablename__ = "conversations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    public_id: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    owner: Mapped[str] = mapped_column(String(64), index=True)  # anonymous browser id or api key prefix
    title: Mapped[str] = mapped_column(String(200), default="New chat")
    context_scan_id: Mapped[int | None] = mapped_column(Integer)  # chat opened from a report


class Message(Base):
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # user | assistant
    content: Mapped[str] = mapped_column(Text, default="")
    steps: Mapped[list] = mapped_column(JSONB, default=list)  # tool calls shown in the UI
    sources: Mapped[list] = mapped_column(JSONB, default=list)  # [{title, url}]
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DeprecationChange(Base):
    """What the Librarian noticed changing on a vendor page (new retirement, moved date, new status)."""

    __tablename__ = "deprecation_changes"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    platform: Mapped[str] = mapped_column(String(60), index=True)
    identifier: Mapped[str] = mapped_column(String(200))
    change: Mapped[str] = mapped_column(String(30))  # added | date_changed | status_changed
    old_value: Mapped[str] = mapped_column(Text, default="")
    new_value: Mapped[str] = mapped_column(Text, default="")
    source_url: Mapped[str] = mapped_column(Text, default="")
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class ContractRule(TimestampMixin, Base):
    """A vendor rule about what a model accepts: rejected/ignored parameters, response shape, SDK-version breaks."""

    __tablename__ = "contract_rules"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key: Mapped[str] = mapped_column(String(120), unique=True)
    vendor: Mapped[str] = mapped_column(String(60))
    platform: Mapped[str] = mapped_column(String(60), index=True)
    model_regex: Mapped[str] = mapped_column(Text)  # matched against the model ID used by a call
    param: Mapped[str] = mapped_column(String(80))  # request field, or a code pattern key for response-shape rules
    effect: Mapped[str] = mapped_column(String(30))  # rejected | ignored | unsupported | replaced | shape | sdk
    replacement: Mapped[str] = mapped_column(Text, default="")
    detect: Mapped[dict] = mapped_column(JSONB, default=dict)  # value_contains, apis, sdk {ecosystem, package, min_version}
    summary: Mapped[str] = mapped_column(Text, default="")
    quote: Mapped[str] = mapped_column(Text, default="")
    quote_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    source_url: Mapped[str] = mapped_column(Text, default="")

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # infrastructure
    database_url: str = "postgresql+psycopg://defuse:defuse@postgres:5432/defuse"
    redis_url: str = "redis://redis:6379/0"
    workspace_dir: str = "/workspace"  # shared volume: extracted repo snapshots, cleaned after each scan

    # security
    internal_secret: str = "change-me-too"  # Olostep schedules / webhooks send this
    api_key_pepper: str = "change-me"  # mixed into API key hashes

    # public URLs
    app_url: str = "http://localhost:8090"  # where users open the UI (links in alerts, badges, cards)
    public_url: str = ""  # internet-reachable base for Olostep schedules/monitors webhooks (optional)

    # GitHub (optional token raises the API limit from 60 to 5000 req/h; tarballs need no token)
    github_token: str = ""
    max_repo_mb: int = 250  # compressed tarball cap
    max_files: int = 60_000

    # Olostep
    olostep_api_key: str = ""
    olostep_base_url: str = "https://api.olostep.com/v1"
    olostep_credit_budget: int = 600  # hard cap on credits this deployment may spend
    olostep_concurrency: int = 8

    # LLM providers (all OpenAI-compatible). Chains are "provider:model" lists, tried in order.
    gemini_api_key: str = ""
    openrouter_api_key: str = ""
    llm_chain_smart: str = (
        "gemini:gemini-flash-latest,gemini:gemini-3.5-flash,gemini:gemini-2.5-flash,gemini:gemini-3.8-flash,"
        "gemini:gemini-3.7-flash,gemini:gemini-pro-latest,"
        "openrouter:nvidia/nemotron-3.5-super-vl:free,openrouter:meta/muse-ember-1.1:free"
    )
    llm_chain_fast: str = (
        "gemini:gemini-flash-lite-latest,gemini:gemini-3.5-flash-lite,gemini:gemini-3.1-flash-lite,"
        "gemini:gemini-2.5-flash-lite,gemini:gemini-flash-latest,gemini:gemini-3.6-flash,"
        "openrouter:google/gemma-4-31b-it:free"
    )
    llm_rpm_gemini: int = 8
    llm_rpm_openrouter: int = 18
    llm_rpm_overrides: str = "gemini-flash-lite-latest=15,gemini-3.5-flash-lite=15,gemini-3.1-flash-lite=15"
    llm_tpm_gemini: int = 400_000
    llm_tpm_openrouter: int = 1_000_000
    llm_timeout_s: int = 180

    # pipeline tuning
    analyze_top_vulns: int = 12  # advisories the analyst agent deep-reads per scan (cached per advisory)
    horizon_days: int = 365  # "ticking" = shuts down within this many days
    scans_per_hour_per_ip: int = 20


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

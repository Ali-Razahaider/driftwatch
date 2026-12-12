from datetime import date

from app.scanner.breaks import Matcher, state_of

TODAY = date(2026, 12, 12)


def dep(ident, platform="openai", vendor="openai", shutdown="2025-01-01", behavior="error", kind="model", regex=None):
    return {"id": 1, "vendor": vendor, "platform": platform, "identifier": ident, "kind": kind, "status": "shut_down",
            "behavior": behavior, "shutdown_on": date.fromisoformat(shutdown) if shutdown else None, "replacement": "x",
            "quote": "q", "quote_verified": True, "source_url": "", "match_regex": regex}


def run(m, path, text):
    out = {}
    m.scan_file(path, text, out)
    return out


def test_quoted_literal_only_and_no_prefix_match():
    m = Matcher([dep("gpt-4-0613")], TODAY)
    assert run(m, "app.py", 'model = "gpt-4-0613"')
    assert not run(m, "app.py", 'model = "gpt-4-0613-turbo"')
    assert not run(m, "app.py", "# model = 'gpt-4-0613'")
    assert not run(m, "README.md", 'model = "gpt-4-0613"')


def test_hardcoded_vs_mentioned():
    m = Matcher([dep("gpt-4-0613")], TODAY)
    hard = run(m, "app.py", 'model = "gpt-4-0613"')
    listed = run(m, "app.py", 'MODELS = ["gpt-4-0613", "other"]')
    assert next(iter(hard.values())).hits[0].strength == "hardcoded"
    assert next(iter(listed.values())).hits[0].strength == "mentioned"


def test_vertex_only_retirement_needs_vertex_context():
    m = Matcher([dep("gemini-1.0-pro", platform="vertex-ai", vendor="google")], TODAY)
    assert not run(m, "a.py", 'model = "gemini-1.0-pro"')
    assert run(m, "a.py", 'import vertexai\nmodel = "gemini-1.0-pro"')


def test_word_like_ids_ignored():
    m = Matcher([dep("command", platform="cohere", vendor="cohere")], TODAY)
    assert not run(m, "a.py", 'import cohere\nx = {"command": 1}')


def test_runtimes_and_actions():
    m = Matcher([dep("python3.8", platform="aws-lambda", vendor="aws", kind="runtime", behavior="unsupported"),
                 dep("actions/upload-artifact@v3", platform="github-actions", vendor="github", kind="action",
                     regex=r"uses:\s*['\"]?actions/upload-artifact@v3\b")], TODAY)
    assert run(m, "serverless.yml", "  runtime: python3.8")
    assert not run(m, "serverless.yml", "  runtime: python3.11")
    assert run(m, "lib/stack.ts", "runtime: lambda.Runtime.PYTHON_3_8,")
    assert run(m, ".github/workflows/ci.yml", "      - uses: actions/upload-artifact@v3")


def test_states():
    assert state_of(dep("a", shutdown="2026-01-01"), TODAY, 365) == "exploded"
    assert state_of(dep("a", shutdown="2026-01-01", behavior="reroute"), TODAY, 365) == "rerouted"
    assert state_of(dep("a", shutdown="2027-02-01"), TODAY, 365) == "ticking"
    assert state_of(dep("a", shutdown="2029-02-01"), TODAY, 365) is None


def test_live_replacement_chain():
    from app.scanner.breaks import live_replacement
    info = {"llama3-70b-8192": (date(2025, 8, 30), "llama-3.3-70b-versatile"),
            "llama-3.3-70b-versatile": (date(2026, 8, 16), "openai/gpt-oss-120b or qwen/qwen3.6-27b"),
            "qwen/qwen3.6-27b": (date(2026, 9, 14), "qwen/qwen3.8-27b")}
    target, hops = live_replacement("llama-3.3-70b-versatile", info, TODAY, skip={"llama3-70b-8192"})
    assert target == "openai/gpt-oss-120b" and hops == ["llama-3.3-70b-versatile"]
    assert live_replacement("gpt-9-turbo", {}, TODAY) == ("gpt-9-turbo", [])


def test_runtime_case_insensitive():
    m = Matcher([dep("nodejs16.x", platform="aws-lambda", vendor="aws", kind="runtime", behavior="unsupported")], TODAY)
    assert run(m, "serverless.yml", "  runtime: NodeJS16.x")
    assert not run(m, "x.yml", "runtime: NodeJS")


def test_catalog_files_are_not_hardcoded():
    ids = [f"gpt-x-{i}0" for i in range(9)]
    m = Matcher([dep(i) for i in ids], TODAY)
    text = "\n".join(f'  {{"model": "{i}", "price": 1}},' for i in ids)
    out = run(m, "models.json", text)
    assert len(out) == 9
    assert all(h.strength == "catalog" for f in out.values() for h in f.hits)
    assert not any(f.hardcoded for f in out.values())


def test_language_eol():
    m = Matcher([dep("3.8", platform="python", vendor="python", kind="language", behavior="unsupported", shutdown="2024-10-07"),
                 dep("16", platform="nodejs", vendor="nodejs", kind="language", behavior="unsupported", shutdown="2023-09-11")], TODAY)
    assert run(m, "Dockerfile", "FROM python:3.8-slim AS base")
    assert run(m, "backend/Dockerfile", "FROM docker.io/library/node:16-alpine")
    assert not run(m, "Dockerfile", "FROM python:3.12-slim")
    assert run(m, "docker-compose.yml", "    image: node:16")
    assert run(m, ".nvmrc", "v16.20.0\n")
    assert run(m, ".python-version", "3.8.18\n")
    assert run(m, ".github/workflows/ci.yml", "          python-version: '3.8'")
    assert not run(m, ".github/workflows/ci.yml", "          python-version: ${{ matrix.python }}")


def test_language_horizon_is_shorter():
    assert state_of(dep("22", kind="language", behavior="unsupported", shutdown="2027-04-30"), TODAY, 365) == "ticking"
    assert state_of(dep("3.11", kind="language", behavior="unsupported", shutdown="2027-10-31"), TODAY, 365) is None
    assert state_of(dep("3.10", kind="language", behavior="unsupported", shutdown="2026-10-01"), TODAY, 365) == "unsupported"

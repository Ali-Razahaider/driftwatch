from app.scanner.paths import is_comment, is_scannable, path_scope


def test_scopes():
    assert path_scope("integrations/vercel-ai-sdk/config/test-config.ts") == "test"
    assert path_scope("tests/ci/test_llm.py") == "test"
    assert path_scope("src/app.test.ts") == "test"
    assert path_scope("examples/chat/app.py") == "example"
    assert path_scope("README.md") == "docs"
    assert path_scope("mem0/llms/groq.py") == "prod"
    assert path_scope("src/contest/runner.py") == "prod"


def test_scannable_and_comments():
    assert is_scannable(".github/workflows/ci.yml")
    assert not is_scannable("package-lock.json")
    assert is_scannable("serverless.yml")
    assert is_comment("  # model = 'gpt-4'")
    assert not is_comment("model = 'gpt-4'  # default")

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


def test_version_files_scannable():
    for f in ["Dockerfile", "api/Dockerfile.prod", "deploy/web.dockerfile", ".nvmrc", ".python-version", "runtime.txt"]:
        assert is_scannable(f), f
    assert path_scope("runtime.txt") == "prod"


def test_manifests_not_docs_and_example_repos():
    from app.scanner.paths import examples_are_the_product
    assert path_scope("requirements.txt") == "prod"
    assert path_scope("requirements/dev.txt") != "docs"
    assert path_scope("NOTES.txt") == "docs"
    assert examples_are_the_product(["README.md", "examples/a/app.py", "examples/b/main.py"])
    assert not examples_are_the_product(["src/a.py", "src/b.py", "src/c.py", "examples/x.py"])


def test_underscore_test_dirs():
    assert path_scope("packages/mistral/src/__fixtures__/mistral-reasoning.json") == "test"
    assert path_scope("src/__snapshots__/x.ts") == "test"
    assert path_scope("src/__tests__/a.ts") == "test"
    assert path_scope("src/evaluation/run.py") == "prod"

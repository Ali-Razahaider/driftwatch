"""Where a file lives decides how much a finding in it matters."""

import re

TEST_RE = re.compile(
    r"(^|/)_*(tests?|spec|specs|e2e|fixtures?|mocks?|testdata|test_data|benchmarks?|stories|cassettes|snapshots?|evals?)_*(/|$)"
    r"|(^|/)test[-_.][^/]*$|[-_]tests?\.[a-z]+$|_test\.[a-z]+$|\.test\.[a-z]+$|\.spec\.[a-z]+$|\.stories\.[a-z]+$|(^|/)conftest\.py$|^t/",
    re.I,
)
EXAMPLE_RE = re.compile(r"(^|/)(examples?|samples?|demos?|cookbooks?|docs?|notebooks?|tutorials?|playground)(/|$)", re.I)
DOC_EXT = (".md", ".mdx", ".rst", ".txt", ".adoc", ".ipynb", ".html", ".htm")
CODE_EXT = (".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".go", ".java", ".kt", ".kts", ".rb", ".rs", ".php", ".cs",
            ".swift", ".scala", ".dart", ".ex", ".exs", ".lua", ".r", ".jl", ".vue", ".svelte", ".astro")
CONFIG_EXT = (".yaml", ".yml", ".json", ".toml", ".tf", ".ini", ".cfg", ".env", ".properties", ".hcl", ".conf")
CONFIG_NAMES = (".env.example", ".env.sample", ".env.template", "dockerfile", "serverless.yml", "template.yaml", "samconfig.toml",
                ".nvmrc", ".node-version", ".python-version", "runtime.txt")


def path_scope(path: str) -> str:
    """prod | test | example | docs"""
    low = path.lower()
    name = low.rsplit("/", 1)[-1]
    in_req_dir = low.startswith("requirements/") or "/requirements/" in low
    is_manifest = name == "runtime.txt" or ((name.startswith(("requirements", "constraints")) or in_req_dir) and name.endswith((".txt", ".in")))
    if low.endswith(DOC_EXT) and not is_manifest:
        return "docs"
    if TEST_RE.search(low):
        return "test"
    if EXAMPLE_RE.search(low):
        return "example"
    return "prod"


def is_scannable(path: str) -> bool:
    low = path.lower()
    name = low.rsplit("/", 1)[-1]
    if "lock" in name and name.endswith((".json", ".yaml", ".lock", ".toml")):
        return False
    if name.endswith((".min.js", ".bundle.js", ".map")):
        return False
    if name.startswith("dockerfile") or name.endswith(".dockerfile"):
        return True
    return low.endswith(CODE_EXT) or low.endswith(CONFIG_EXT) or name in CONFIG_NAMES or name.startswith(".env.") \
        or low.startswith(".github/workflows/")


COMMENT_PREFIXES = ("#", "//", "*", "/*", "<!--", "--", ";", "'''", '"""')


def is_comment(line: str) -> bool:
    return line.lstrip().startswith(COMMENT_PREFIXES)


def examples_are_the_product(files: list[str]) -> bool:
    """Quickstarts/sample repos keep all their code under examples/: then examples ARE production."""
    prod = sum(1 for f in files if f.lower().endswith(CODE_EXT) and path_scope(f) == "prod")
    examples = sum(1 for f in files if f.lower().endswith(CODE_EXT) and path_scope(f) == "example")
    return prod < 3 and examples > 0

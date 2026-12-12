"""Where a file lives decides how much a finding in it matters."""

import re

TEST_RE = re.compile(
    r"(^|/)(tests?|__tests__|__mocks__|spec|specs|e2e|fixtures?|mocks?|testdata|test_data|benchmarks?|stories|cassettes|snapshots?)(/|$)"
    r"|(^|/)test[-_.][^/]*$|[-_]tests?\.[a-z]+$|_test\.[a-z]+$|\.test\.[a-z]+$|\.spec\.[a-z]+$|\.stories\.[a-z]+$|(^|/)conftest\.py$|^t/",
    re.I,
)
EXAMPLE_RE = re.compile(r"(^|/)(examples?|samples?|demos?|cookbooks?|docs?|notebooks?|tutorials?|playground)(/|$)", re.I)
DOC_EXT = (".md", ".mdx", ".rst", ".txt", ".adoc", ".ipynb", ".html", ".htm")
CODE_EXT = (".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".go", ".java", ".kt", ".kts", ".rb", ".rs", ".php", ".cs",
            ".swift", ".scala", ".dart", ".ex", ".exs", ".lua", ".r", ".jl", ".vue", ".svelte", ".astro")
CONFIG_EXT = (".yaml", ".yml", ".json", ".toml", ".tf", ".ini", ".cfg", ".env", ".properties", ".hcl", ".conf")
CONFIG_NAMES = (".env.example", ".env.sample", ".env.template", "dockerfile", "serverless.yml", "template.yaml", "samconfig.toml")


def path_scope(path: str) -> str:
    """prod | test | example | docs"""
    low = path.lower()
    if low.endswith(DOC_EXT):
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
    return low.endswith(CODE_EXT) or low.endswith(CONFIG_EXT) or name in CONFIG_NAMES or name.startswith(".env.") \
        or low.startswith(".github/workflows/")


COMMENT_PREFIXES = ("#", "//", "*", "/*", "<!--", "--", ";", "'''", '"""')


def is_comment(line: str) -> bool:
    return line.lstrip().startswith(COMMENT_PREFIXES)

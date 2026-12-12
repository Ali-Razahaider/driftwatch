from app.agents.librarian import CONTRACT_ROWS, CONTRACT_SOURCES
from app.scanner.contracts import check_file, find_calls

PLATFORM = {s["url"]: (s["platform"], s["vendor"]) for s in CONTRACT_SOURCES}
RULES = [dict(r, quote_verified=True, platform=PLATFORM[u][0], vendor=PLATFORM[u][1]) for u, rows in CONTRACT_ROWS.items() for r in rows]


def keys(hits):
    return sorted({h.rule["key"] for h in hits})


def test_openai_max_tokens_on_reasoning_model():
    py = '''
from openai import OpenAI
client = OpenAI()
resp = client.chat.completions.create(
    model="gpt-5.2",
    messages=[{"role": "user", "content": "hi"}],
    max_tokens=512,
)
'''
    hits = check_file("app/llm.py", py, RULES, {})
    assert keys(hits) == ["openai.reasoning.max_tokens"]
    assert hits[0].line == 7


def test_openai_max_tokens_on_gpt4o_is_fine():
    py = 'client.chat.completions.create(model="gpt-4o", messages=m, max_tokens=512)\n'
    assert check_file("a.py", py, RULES, {}) == []


def test_max_completion_tokens_not_confused_with_max_tokens():
    py = 'client.chat.completions.create(model="o3", messages=m, max_completion_tokens=512)\n'
    assert check_file("a.py", py, RULES, {}) == []


def test_anthropic_opus55_sampling_and_constant_resolution():
    py = '''
MODEL = "claude-opus-5-5"
msg = client.messages.create(
    model=MODEL,
    max_tokens=1024,
    temperature=0.2,
    messages=[{"role": "user", "content": q}],
)
print(msg.content[0].text)
'''
    hits = check_file("svc.py", py, RULES, {})
    assert "anthropic.opus55.temperature" in keys(hits)
    assert "anthropic.opus55.content0" in keys(hits)


def test_anthropic_thinking_disabled_only_when_value_matches():
    bad = 'client.messages.create(model="claude-opus-5-5", max_tokens=1, thinking={"type": "disabled"}, messages=m)\n'
    ok = 'client.messages.create(model="claude-opus-5-5", max_tokens=1, thinking={"type": "adaptive"}, messages=m)\n'
    assert "anthropic.opus55.thinking" in keys(check_file("a.py", bad, RULES, {}))
    assert "anthropic.opus55.thinking" not in keys(check_file("a.py", ok, RULES, {}))


def test_sdk_rule_uses_lockfile_version():
    py = 'client.messages.create(model="claude-sonnet-4-5", max_tokens=1, temperature=0.5, messages=m)\n'
    active = check_file("a.py", py, RULES, {("PyPI", "anthropic"): "2.1.0"})
    old = check_file("a.py", py, RULES, {("PyPI", "anthropic"): "1.9.0"})
    none = check_file("a.py", py, RULES, {})
    assert [h.rule["_sdk_active"] for h in active if h.rule["effect"] == "sdk"] == [True]
    assert [h.rule["_sdk_active"] for h in old if h.rule["effect"] == "sdk"] == [False]
    assert not [h for h in none if h.rule["effect"] == "sdk"]


def test_gemini_ignored_sampling_ts_and_langchain():
    ts = '''
const res = await ai.models.generateContent({
  model: "gemini-3.8-flash",
  contents: prompt,
  config: { temperature: 0.7, topP: 0.9, thinkingBudget: 1024 },
});
'''
    k = keys(check_file("src/ai.ts", ts, RULES, {}))
    assert {"gemini.36.temperature", "gemini.36.top_p", "gemini.36.thinking_budget"} <= set(k)
    lc = 'llm = ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0.3)\n'
    assert check_file("a.py", lc, RULES, {}) == []  # 2.5 still honours temperature


def test_comments_ignored_and_dynamic_model_is_conditional():
    py = 'from openai import OpenAI\n# client.chat.completions.create(model="gpt-5", max_tokens=5)\nclient.chat.completions.create(model=cfg.model, max_tokens=5)\n'
    hits = check_file("a.py", py, RULES, {})
    assert [(h.rule["effect"], h.line) for h in hits] == [("conditional", 3)]
    assert find_calls("README.md", py) == []


def test_quote_inside_parentheses_on_long_page():
    from app.agents.librarian import verify_quote
    page = ("x " * 400) + "Remove deprecated sampling parameters ( `temperature`, `top_p`), `candidate_count` (unsupported in Gemini 3 and later), and more."
    assert verify_quote("`candidate_count` (unsupported in Gemini 3 and later)", page)


def test_dynamic_model_conditional_and_sdk_rules():
    py = '''from openai import OpenAI
def call(client, model, prompt):
    return client.chat.completions.create(model=model, messages=[{"role": "user", "content": prompt}], max_tokens=800)

def ask(client, cfg):
    return client.messages.create(model=cfg.model, max_tokens=100, temperature=0.2, messages=m)
'''
    hits = check_file("llm/providers.py", py, RULES, {("PyPI", "anthropic"): "2.0.1"})
    effects = sorted((h.rule["key"], h.rule["effect"]) for h in hits)
    assert ("openai.reasoning.max_tokens", "conditional") in effects
    assert ("anthropic.api20261021.temperature", "sdk") in effects
    # no conditional Anthropic Opus temperature warning for dynamic models (too noisy)
    assert not any(k.startswith("anthropic.opus55") for k, _ in effects)


def test_quote_with_code_formatting_spacing():
    from app.agents.librarian import verify_quote
    page = ("filler " * 200) + "GPT-4o (`gpt-4o-2024-08-06`, `gpt-4o-2024-11-20`)\nmore"
    assert verify_quote("GPT-4o (gpt-4o-2024-08-06, gpt-4o-2024-11-20)", page)
    assert not verify_quote("GPT-5 (gpt-5-2025-08-07)", page)


def test_raw_http_payload_conditional():
    src = 'async def chat(model, prompt):\n    payload = {"model": model, "messages": [], "max_tokens": 512}\n    r = await client.post(f"{BASE}/chat/completions", json=payload)\n'
    hits = check_file("app/llm.py", src, RULES, {})
    assert len(hits) == 1 and hits[0].rule["effect"] == "conditional" and hits[0].line == 2


def test_raw_http_literal_reasoning_model_rejected():
    src = 'const body = { model: "gpt-5.2", max_tokens: 800 };\nawait fetch("https://api.openai.com/v1/chat/completions", { body: JSON.stringify(body) });\n'
    hits = check_file("src/llm.ts", src, RULES, {})
    assert len(hits) == 1 and hits[0].rule["effect"] == "rejected"


def test_raw_http_skips_when_file_handles_both():
    src = 'payload = {"max_tokens": 5}\nif reasoning: payload["max_completion_tokens"] = payload.pop("max_tokens")\nhttpx.post(url + "/chat/completions", json=payload)\n'
    assert check_file("app/llm.py", src, RULES, {}) == []


def test_raw_http_ignores_type_annotations_and_stop_reasons():
    src = 'interface Opts { max_tokens: number }\nif (e.stop_reason === "max_tokens") {}\nfetch("/chat/completions")\n'
    assert check_file("src/a.ts", src, RULES, {}) == []


def test_openai_gpt5_temperature_rejected_but_gpt6_and_gpt4o_fine():
    mk = lambda m: f'client.chat.completions.create(\n    model="{m}",\n    temperature=0.2,\n    messages=[],\n)\n'
    assert [h.rule["key"] for h in check_file("a.py", mk("gpt-5-mini"), RULES, {})] == ["openai.reasoning.temperature"]
    assert check_file("a.py", mk("gpt-6-luna"), RULES, {}) == []
    assert check_file("a.py", mk("gpt-4o"), RULES, {}) == []


def test_raw_http_skips_anthropic_payloads():
    src = 'fetch(BASE + "/chat/completions")\nconst a = { model: "claude-sonnet-5", max_tokens: 100 };\nawait client.messages.create({ model: "qwen", max_tokens: 5 });\n'
    assert check_file("src/a.ts", src, RULES, {}) == []


def test_raw_http_openai_branch_next_to_anthropic_branch():
    src = ('async def call(model, is_anthropic):\n    if is_anthropic:\n        payload = {"model": model, "max_tokens": 5}\n'
           '        headers = {"x-api-key": k}\n    else:\n        payload = {\n            "model": model,\n            "max_tokens": 5,\n        }\n'
           '        url = f"{base}/chat/completions"\n')
    hits = check_file("app/llm.py", src, RULES, {})
    assert len(hits) == 1 and hits[0].line == 8


def test_raw_http_ignores_match_case_on_stop_reason():
    src = 'url = base + "/chat/completions"\nmatch reason:\n    case "tool_calls" | "max_tokens":\n        pass\n'
    assert check_file("app/p.py", src, RULES, {}) == []


def test_dynamic_requires_openai_client():
    body = 'r = client.chat.completions.create(\n    model=settings.model,\n    max_tokens=5,\n)\n'
    assert check_file("a.py", "from groq import Groq\n" + body, RULES, {}) == []
    assert check_file("a.py", body, RULES, {}) == []
    assert len(check_file("a.py", "from openai import OpenAI\n" + body, RULES, {})) == 1

/** Landing copy and sourced facts. Every number here was read on the linked page. */

export type Source = { label: string; url: string };

export const STATS: { n: string; label: string; src: Source }[] = [
  {
    n: "31%",
    label: "of breaches now start with an exploited vulnerability, the most common way in.",
    src: { label: "Verizon DBIR 2026", url: "https://www.verizon.com/about/news/breach%2Dindustry%2Dwide%2Ddbir%2Dfinds" },
  },
  {
    n: "29%",
    label: "of vulnerabilities exploited in 2025 were attacked on or before the day they were published.",
    src: { label: "VulnCheck, State of Exploitation 2026", url: "https://www.vulncheck.com/blog/state-of-exploitation-2026" },
  },
  {
    n: "$10.22M",
    label: "average cost of a breach in the US. 13% of organisations reported breaches of AI models or apps.",
    src: { label: "IBM Cost of a Data Breach 2025", url: "https://newsroom.ibm.com/2025-07-30-ibm-report-13-of-organizations-reported-breaches-of-ai-models-or-applications,-97-of-which-reported-lacking-proper-ai-access-controls" },
  },
  {
    n: "739",
    label: "GitHub issues this year from code calling a Claude model that returned not_found_error. Ten times 2025.",
    src: { label: "GitHub issue search", url: "https://github.com/search?q=%22not_found_error%22+%22model%3A+claude%22+created%3A%3E%3D2026-01-01&type=issues" },
  },
];

export type Moment = { kind: "break" | "exploit"; when: string; line: string; fact: string; cost: string; src: Source };

export const MOMENTS: Moment[] = [
  {
    kind: "break",
    when: "Friday, 4:52 pm",
    line: "Every request to the model returns 404.",
    fact: "Once a model is retired, the vendor's API stops answering. Anthropic: “Once the model is retired, requests to it fail… the Messages API returns a 404.”",
    cost: "Anthropic gives at least 60 days' notice. Your code doesn't read it.",
    src: { label: "Anthropic model deprecations", url: "https://platform.claude.com/docs/en/about-claude/model-deprecations" },
  },
  {
    kind: "break",
    when: "The morning after an upgrade",
    line: "One renamed parameter. 100% of requests fail.",
    fact: "OpenClaw pointed its config at GPT-5.2 and kept sending max_tokens. Every call returned 400, and the retries failed the same way.",
    cost: "813 GitHub issues this year report the same rejection.",
    src: { label: "Write-up", url: "https://dev.to/oolongtea2026/the-one-parameter-that-broke-every-gpt-5-call-5ead" },
  },
  {
    kind: "exploit",
    when: "After the fix was already public",
    line: "One unpatched library. 147 million people.",
    fact: "Equifax ran a version of Apache Struts with a known, already-fixed flaw. Attackers used it to take the personal data of 147 million people.",
    cost: "Settlement: up to $425 million.",
    src: { label: "US FTC", url: "https://www.ftc.gov/enforcement/refunds/equifax-data-breach-settlement" },
  },
  {
    kind: "exploit",
    when: "While the models were training",
    line: "AI clusters, quietly working for someone else.",
    fact: "ShadowRay: attackers exploited a known flaw in Ray, the framework behind many AI workloads. Thousands of exposed servers were compromised; a second wave turned them into a self-spreading botnet.",
    cost: "Compute at risk: “almost a billion USD.”",
    src: { label: "Oligo Security", url: "https://www.oligo.security/blog/shadowray-attack-ai-workloads-actively-exploited-in-the-wild" },
  },
];

export type Agent = { name: string; role: string; does: string; was: string; log: string; glyph: GlyphName };
export type GlyphName = "herald" | "scout" | "warden" | "tracer" | "marshal" | "mender";

export const AGENTS: Agent[] = [
  {
    name: "Herald",
    glyph: "herald",
    role: "Reads the vendors",
    does: "Reads retirement pages, migration guides and changelogs from OpenAI, Anthropic, Google, AWS, GitHub and more, every day through Olostep. Keeps a rule only while the vendor's own words are still on the page.",
    was: "Librarian",
    log: "Gemini 3.6 notes: temperature, top_p and top_k are now ignored · quote verified",
  },
  {
    name: "Scout",
    glyph: "scout",
    role: "Maps your stack",
    does: "Reads the repo at one commit and maps every LLM call, model ID, runtime, CI action and package. Nothing is installed or run.",
    was: "Fetcher + Inventory",
    log: "Read 607 files at ae229ca · 5 lockfiles, 1,572 packages, 8 LLM calls",
  },
  {
    name: "Warden",
    glyph: "warden",
    role: "Catches what will break",
    does: "Checks every call against the vendors' current rules: models retired or rerouted, parameters a newer model rejects, settings it silently ignores, runtimes and CI actions past end of life.",
    was: "Breaks + Contracts",
    log: "max_tokens fails the moment a reasoning model is configured · uitars.py:152",
  },
  {
    name: "Tracer",
    glyph: "tracer",
    role: "Finds what can be exploited",
    does: "Matches packages to advisories, checks CISA's exploited-in-the-wild list and EPSS, reads each advisory to find the vulnerable function, then traces whether your code reaches it.",
    was: "Advisories + Analyst + Reach",
    log: "litellm 1.83.7 · CVE-2026-59822 exploited in the wild · imported at llms/litellm.py:5",
  },
  {
    name: "Marshal",
    glyph: "marshal",
    role: "Ranks and alerts",
    does: "Ranks findings by what breaks first and what attackers use. Re-checks every monitored repo within the hour of a new exploit or retirement, and alerts only on what's new.",
    was: "Verdict + notifications",
    log: "CISA added a Vite flaw to its exploited list · 3 monitored repos re-checked",
  },
  {
    name: "Mender",
    glyph: "mender",
    role: "Explains and fixes",
    does: "Answers questions with your code open, quotes the vendor, and writes a patch for your commit, with a replacement that isn't about to be retired too.",
    was: "Copilot + Fixer",
    log: "Patch: max_tokens → max_completion_tokens in 1 file · replacement verified live",
  },
];

export const ISSUES: [string, string, string][] = [
  ["openai/openai-agents-js", "Chat Completions model sends deprecated max_tokens, which reasoning models reject", "https://github.com/openai/openai-agents-js/issues/2843"],
  ["github/copilot-cli", "Chat Completions sends unsupported max_tokens for GPT-5.1", "https://github.com/github/copilot-cli/issues/5677"],
  ["ClickHouse/ClickHouse", "Unsupported parameter: 'max_tokens' with newer OpenAI models", "https://github.com/ClickHouse/ClickHouse/issues/132808"],
  ["mem0ai/mem0", "GPT-6 models send unsupported max_tokens instead of max_completion_tokens", "https://github.com/mem0ai/mem0/issues/7836"],
  ["SAP/ai-sdk-python", "Proxy forwards unsupported 'temperature' and 'n' to reasoning models", "https://github.com/SAP/ai-sdk-python/issues/231"],
  ["confident-ai/deepeval", "Always sends temperature=0.0, so servers that reject it return 400", "https://github.com/confident-ai/deepeval/issues/3959"],
];

export const FAQ: [string, string][] = [
  ["What does Driftwatch watch?", "Two kinds of risk. What will break: LLM models that are retired or rerouted, parameters a newer model rejects or silently ignores, and runtimes and CI actions past end of life. What can be exploited: dependency vulnerabilities on CISA's exploited-in-the-wild list, or ones your code actually calls."],
  ["How is this different from Dependabot, Snyk or Socket?", "Keep them. They watch package versions and malicious packages. None of the major security platforms reads the model and parameters each LLM call sends, or tells you a model your code calls retires in 41 days. Driftwatch also ranks vulnerabilities by whether your code reaches them, which cuts most of the noise."],
  ["What does monitoring do?", "Once you monitor a repo, Marshal re-checks it every day, and within the hour of any new CISA exploited-vulnerability entry or vendor retirement. You get a Slack, Google Chat or webhook alert only when something new appears."],
  ["How do I know a finding is real?", "Every rule quotes the vendor's page and links to it. Herald re-reads those pages daily and drops a rule if the quote disappears. Vulnerabilities come from OSV.dev, CISA KEV and EPSS."],
  ["Does it run my code? Private repos?", "It never runs your code: it reads a snapshot at one commit and deletes it after the scan. Public GitHub repos today; private repos arrive with the GitHub App."],
];

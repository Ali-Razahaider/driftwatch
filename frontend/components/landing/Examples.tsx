"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StateChip } from "../ui";

const EXAMPLES = [
  {
    repo: "google-gemini/gemini-cli",
    stars: "110k",
    state: "exploded",
    where: ".github/workflows/chained_e2e.yml:345",
    code: "GEMINI_MODEL: 'gemini-3-pro-preview'",
    note: "Google's own CLI runs a required CI step on a Gemini model Google shut down on 9 Mar 2026.",
  },
  {
    repo: "openai/openai-quickstart-python",
    stars: "1.8k",
    state: "exploded",
    where: "examples/assistant-basic/assistant.py:14",
    code: 'model="gpt-3.5-turbo",',
    note: "OpenAI's own quickstart calls a model OpenAI shut down on 23 Oct 2026. Everyone who copies it inherits the 404.",
  },
  {
    repo: "browser-use/browser-use",
    stars: "123k",
    state: "exploded",
    where: ".github/workflows/claude.yml:51",
    code: 'model: "claude-opus-4-20250514"',
    note: "Shut down by Anthropic on 15 Jun 2026. The fallback on the next line was retired in Oct 2025.",
  },
  {
    repo: "mem0ai/mem0",
    stars: "70k",
    state: "exploited",
    where: "mem0/llms/litellm.py:5",
    code: "import litellm  # 1.83.7",
    note: "Locks a LiteLLM version with authentication-bypass bugs that CISA lists as exploited in the wild.",
  },
];

export function Examples() {
  const [ids, setIds] = useState<Record<string, string>>({});
  useEffect(() => {
    EXAMPLES.forEach((e) =>
      fetch(`/api/repos/${e.repo}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setIds((m) => ({ ...m, [e.repo]: d.id })))
        .catch(() => {}),
    );
  }, []);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {EXAMPLES.map((e) => {
        const href = ids[e.repo] ? `/scan/${ids[e.repo]}` : `/repo/${e.repo}`;
        return (
          <Link
            key={e.repo}
            href={href}
            className="group flex min-w-0 flex-col rounded-[22px] bg-panel p-5 shadow-[0_0_0_1px_var(--color-line)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_0_0_1px_var(--color-ink-3),0_24px_40px_-28px_rgba(15,20,25,.45)] sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="truncate font-mono text-[13px] text-ink-2">
                {e.repo} <span className="text-ink-3">· {e.stars}★</span>
              </span>
              <StateChip state={e.state} />
            </div>
            <div className="mt-4 overflow-hidden rounded-xl bg-stage">
              <p className="px-4 pt-2.5 font-mono text-[11px] text-[#7f8b99]">{e.where}</p>
              <pre className="overflow-x-auto px-4 pt-1 pb-3 font-mono text-[13px] text-[#ffd28a]">{e.code}</pre>
            </div>
            <p className="mt-4 flex-1 text-[15px] leading-relaxed text-ink-2">{e.note}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-ink">
              Open the report <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </Link>
        );
      })}
    </div>
  );
}

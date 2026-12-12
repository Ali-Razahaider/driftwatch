"use client";

import { useEffect, useState } from "react";
import { cx, Mark } from "../ui";

const TABS = ["Slack", "Google Chat", "Webhook", "README badge"] as const;

/** What Marshal actually sends. Formats match backend/app/tasks/notify.py. */
export function Alerts() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Slack");
  const [origin, setOrigin] = useState("https://your-driftwatch");
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <div className="overflow-hidden rounded-[20px] bg-panel ring-1 ring-line">
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line p-2">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cx("shrink-0 rounded-lg px-3.5 py-2 text-[14px] font-medium transition-colors", tab === t ? "bg-ink text-white" : "text-ink-2 hover:bg-line-2 hover:text-ink")}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="px-5 pt-4 text-[12.5px] text-ink-3 sm:px-7">Example alert for a monitored repo</p>
      <div key={tab} className="feed-line min-h-[260px] p-5 pt-3 sm:p-7 sm:pt-3">
        {tab === "Slack" && (
          <div className="flex gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ink">
              <Mark dark className="h-6 w-6" />
            </span>
            <div className="min-w-0 text-[15px] leading-relaxed">
              <p>
                <b>Driftwatch</b> <span className="text-[12px] text-ink-3">APP · 9:14 AM</span>
              </p>
              <p className="mt-1">
                <b>Driftwatch · acme/checkout-api</b>: 1 vulnerability exploited in the wild · 1 call a model will reject
              </p>
              <ul className="mt-1.5 space-y-1 text-ink-2">
                <li>• litellm 1.83.7: CVE-2026-59822 is on CISA&apos;s exploited list, and your code imports it</li>
                <li>• gpt-5.2 rejects `max_tokens` (src/llm/client.py:41)</li>
              </ul>
              <p className="mt-1.5 text-blue underline underline-offset-2">Open report</p>
            </div>
          </div>
        )}
        {tab === "Google Chat" && (
          <div className="max-w-xl overflow-hidden rounded-xl ring-1 ring-line">
            <div className="border-b border-line bg-bg px-4 py-3">
              <p className="font-semibold">Driftwatch · acme/checkout-api</p>
              <p className="text-[13px] text-ink-2">1 vulnerability exploited in the wild · 1 call a model will reject</p>
            </div>
            <div className="space-y-2 px-4 py-3 text-[14px]">
              <p>
                <b>litellm 1.83.7 is exploited in the wild</b>
                <br />
                <span className="text-ink-2">Upgrade litellm to 1.96.2 or later</span>
              </p>
              <p>
                <b>gpt-5.2 rejects `max_tokens`</b>
                <br />
                <span className="text-ink-2">Rename `max_tokens` to `max_completion_tokens`</span>
              </p>
              <span className="inline-block rounded-md px-1 py-1 text-[14px] font-medium text-blue">Open report</span>
            </div>
          </div>
        )}
        {tab === "Webhook" && (
          <pre className="overflow-x-auto rounded-xl bg-stage p-4 font-mono text-[12.5px] leading-relaxed text-[#d8dee6]">
            <span className="text-[#8d99ad]">POST your-endpoint{"\n"}X-Driftwatch-Event: driftwatch.new_findings{"\n"}X-Driftwatch-Signature: sha256=…{"\n\n"}</span>
            {`{
  "repo": "acme/checkout-api",
  "findings": [{
    "category": "security", "state": "exploited", "severity": "critical",
    "title": "litellm 1.83.7: 1 vulnerability exploited in the wild",
    "fix": "Upgrade litellm to 1.96.2 or later",
    "locations": ["app/llm/router.py:5"]
  }]
}`}
          </pre>
        )}
        {tab === "README badge" && (
          <div>
            <p className="text-[15px] text-ink-2">Show the watch on your repo. The grade updates on every scan.</p>
            <div className="mt-5 inline-flex overflow-hidden rounded font-mono text-[12px] text-white">
              <span className="bg-[#555] px-2 py-1">driftwatch</span>
              <span className="bg-safe px-2 py-1">A · nothing breaking</span>
            </div>
            <pre className="mt-5 overflow-x-auto rounded-xl bg-bg p-4 font-mono text-[12.5px] ring-1 ring-line">{`![driftwatch](${origin}/api/badge/acme/checkout-api.svg)`}</pre>
          </div>
        )}
      </div>
    </div>
  );
}

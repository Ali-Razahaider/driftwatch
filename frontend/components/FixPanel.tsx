"use client";

import { Check, Copy, Download, Wand2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, cx, Notice } from "./ui";

type Fix = { summary: string; patch: string; caveats: string[]; edits: unknown[] };

export function FixPanel({ findingId, identifier }: { findingId: number; identifier: string }) {
  const [fix, setFix] = useState<Fix | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  if (!fix)
    return (
      <div className="mt-3">
        <Button
          variant="secondary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setErr("");
            try {
              setFix(await api<Fix>(`/api/findings/${findingId}/fix`, { method: "POST" }));
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Couldn't generate a fix.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Wand2 className="h-4 w-4" /> {busy ? "Writing a patch…" : "Suggest a fix"}
        </Button>
        {err && <p className="mt-2 text-sm text-red">{err}</p>}
      </div>
    );

  if (!fix.patch)
    return (
      <div className="mt-3 w-full basis-full">
        <Notice tone="info">{fix.caveats[0] || "No safe automatic edit for this one. Follow the fix above."}</Notice>
      </div>
    );

  const file = `driftwatch-${identifier.replace(/[^\w.-]+/g, "-").slice(0, 40)}.patch`;
  return (
    <div className="mt-4 w-full basis-full overflow-hidden rounded-xl ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-line-2/60 px-3 py-2">
        <p className="text-sm font-medium">{fix.summary}</p>
        <div className="flex gap-1">
          <button
            onClick={() => {
              navigator.clipboard.writeText(fix.patch);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-ink-2 hover:bg-panel hover:text-ink"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-green" /> : <Copy className="h-3.5 w-3.5" />} Copy
          </button>
          <a
            href={`data:text/x-diff;charset=utf-8,${encodeURIComponent(fix.patch)}`}
            download={file}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-ink-2 hover:bg-panel hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" /> .patch
          </a>
        </div>
      </div>
      <pre className="max-h-80 overflow-auto bg-panel py-2 font-mono text-[12.5px] leading-relaxed">
        {fix.patch.split("\n").map((l, i) => (
          <div
            key={i}
            className={cx(
              "px-3",
              l.startsWith("+") && !l.startsWith("+++") && "bg-green-tint text-green",
              l.startsWith("-") && !l.startsWith("---") && "bg-red-tint text-red",
              (l.startsWith("@@") || l.startsWith("---") || l.startsWith("+++")) && "text-ink-3",
            )}
          >
            {l || " "}
          </div>
        ))}
      </pre>
      {fix.caveats.length > 0 && (
        <ul className="space-y-1 border-t border-line bg-bg px-3 py-2.5 text-xs text-ink-2">
          {fix.caveats.map((c) => (
            <li key={c}>Check: {c}</li>
          ))}
        </ul>
      )}
      <p className="border-t border-line bg-bg px-3 py-1.5 text-[11px] text-ink-3">Apply with <code className="font-mono">git apply {file}</code>. Review before merging.</p>
    </div>
  );
}

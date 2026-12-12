"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, cx } from "./ui";

export const EXAMPLES = ["browser-use/browser-use", "google-gemini/gemini-cli", "mem0ai/mem0", "2FastLabs/agent-squad"];

export function RepoInput({ size = "lg", autoFocus = false, showExamples = true }: { size?: "md" | "lg"; autoFocus?: boolean; showExamples?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(repo: string) {
    if (!repo.trim()) {
      setError("Paste a GitHub repo, like owner/name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: repo.trim() }) });
      router.push(`/scan/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the scan.");
      setBusy(false);
    }
  }

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(value);
        }}
        className={cx(
          "flex items-center gap-2 rounded-xl border border-line bg-panel p-1.5 shadow-[0_1px_2px_rgba(18,24,33,.05)] focus-within:border-ink-3",
          size === "lg" && "sm:p-2",
        )}
      >
        <span className="hidden pl-2.5 font-mono text-sm text-ink-3 sm:inline">github.com/</span>
        <label htmlFor="repo" className="sr-only">
          GitHub repository
        </label>
        <input
          id="repo"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          placeholder="owner/repo"
          className={cx("min-w-0 flex-1 bg-transparent px-2 font-mono outline-none placeholder:text-ink-3 sm:px-0", size === "lg" ? "py-2 text-[16px]" : "py-1.5 text-sm")}
        />
        <Button type="submit" busy={busy} size={size === "lg" ? "lg" : "md"}>
          Scan repo
        </Button>
      </form>
      {error && <p className="mt-2 text-sm text-red">{error}</p>}
      {showExamples && (
        <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1.5 text-sm text-ink-3">
          <span className="mr-1">Try</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={busy}
              onClick={() => {
                setValue(ex);
                go(ex);
              }}
              className="rounded-md px-1.5 py-0.5 font-mono text-[13px] text-ink-2 underline decoration-line underline-offset-4 hover:bg-line-2 hover:text-ink"
            >
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

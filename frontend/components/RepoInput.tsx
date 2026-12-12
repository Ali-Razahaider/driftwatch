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
          "flex items-center gap-2 rounded-full bg-panel p-1.5 shadow-[0_0_0_1px_var(--color-line),0_12px_32px_-16px_rgba(15,20,25,.25)] transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-ink),0_12px_32px_-16px_rgba(15,20,25,.25)]",
          size === "lg" && "sm:p-2",
        )}
      >
        <span className="hidden pl-4 font-mono text-sm text-ink-3 sm:inline">github.com/</span>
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
          className={cx("min-w-0 flex-1 bg-transparent pl-4 font-mono outline-none placeholder:text-ink-3 focus-visible:outline-none sm:pl-0", size === "lg" ? "py-2 text-[16px]" : "py-1.5 text-sm")}
        />
        <Button type="submit" variant="fuse" busy={busy} size={size === "lg" ? "lg" : "md"}>
          Scan repo
        </Button>
      </form>
      {error && <p className="mt-2 px-4 text-sm text-red">{error}</p>}
      {showExamples && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-sm text-ink-3">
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
              className="rounded-full bg-panel px-2.5 py-1 font-mono text-[12.5px] text-ink-2 shadow-[0_0_0_1px_var(--color-line)] hover:text-ink hover:shadow-[0_0_0_1px_var(--color-ink-3)]"
            >
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

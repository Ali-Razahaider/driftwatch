"use client";

import { ArrowRight, Check, CornerDownLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { cx, Spinner } from "./ui";

export const EXAMPLES = ["khoj-ai/khoj", "mem0ai/mem0", "google-gemini/gemini-cli", "browser-use/browser-use"];

/** owner/repo from anything a person might paste: owner/repo, a GitHub URL (any page in the repo), or a git@ remote. */
export function normalizeRepo(raw: string): string | null {
  const v = raw.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  if (!v) return null;
  const m =
    v.match(/^git@github\.com:([\w.-]+)\/([\w.-]+)$/i) ||
    v.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)/i) ||
    v.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function RepoInput({ autoFocus = false, showExamples = true, dark = false }: { autoFocus?: boolean; showExamples?: boolean; dark?: boolean; size?: "md" | "lg" }) {
  const router = useRouter();
  const inputId = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const repo = useMemo(() => normalizeRepo(value), [value]);

  async function go(target: string | null) {
    if (!target) {
      setError(value.trim() ? "That doesn't look like a GitHub repo. Try owner/name or a github.com link." : "Paste a GitHub repo, like owner/name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: target }) });
      router.push(`/scan/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the scan.");
      setBusy(false);
    }
  }

  return (
    <div className="repo-entry">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(repo);
        }}
        className={cx(
          "group relative rounded-2xl p-2 transition-shadow",
          dark
            ? "bg-[#152036] shadow-[0_0_0_1px_#2a3850] focus-within:shadow-[0_0_0_2px_#6e8bff]"
            : "bg-panel shadow-[0_0_0_1px_var(--color-line),0_18px_40px_-24px_rgba(15,23,36,.35)] focus-within:shadow-[0_0_0_2px_var(--color-ink),0_18px_40px_-24px_rgba(15,23,36,.35)]",
        )}
      >
        <div className="flex items-center gap-2">
          <span className={cx("hidden pl-3 font-mono text-[15px] sm:inline", dark ? "text-[#6f7d94]" : "text-ink-3")}>github.com/</span>
          <label htmlFor={inputId} className="sr-only">
            GitHub repository
          </label>
          <input
            id={inputId}
            data-repo-input
            aria-invalid={!!error}
            aria-describedby={`${inputId}-hint${error ? ` ${inputId}-error` : ""}`}
            disabled={busy}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError("");
            }}
            autoFocus={autoFocus}
            autoComplete="off"
            spellCheck={false}
            placeholder="owner/repository"
            className={cx(
              "min-w-0 flex-1 bg-transparent py-3 pl-3 font-mono text-[16px] outline-none focus-visible:outline-none sm:pl-0",
              dark ? "text-white placeholder:text-[#94a3bb]" : "text-ink placeholder:text-ink-3",
            )}
          />
          <button
            type="submit"
            disabled={busy}
            className={cx(
              "inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold transition-colors disabled:opacity-70 sm:px-5",
              repo ? "bg-fuse text-white shadow-[0_8px_20px_-8px_rgba(47,85,240,.8)]" : dark ? "bg-[#22304a] text-[#c9d2e0]" : "bg-ink text-white",
            )}
          >
            {busy ? <Spinner /> : null}
            <span>{busy ? "Starting" : "Scan"}</span>
            {!busy && <ArrowRight className="h-4 w-4 transition-transform group-focus-within:translate-x-0.5" />}
          </button>
        </div>
        <div id={`${inputId}-hint`} className={cx("flex items-center justify-between gap-3 px-3 pt-2 pb-1 text-[13px]", dark ? "text-[#8d99ad]" : "text-ink-3")}>
          {repo ? (
            <span className="flex min-w-0 items-center gap-1.5 text-safe">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                <span className="font-mono">{repo}</span>
                <span className={dark ? "text-[#8d99ad]" : "text-ink-3"}> · Scout reads the default branch, nothing runs</span>
              </span>
            </span>
          ) : (
            <span>Public repos · read-only · results in about a minute</span>
          )}
          <span className="hidden items-center gap-1 sm:flex">
            <CornerDownLeft className="h-3.5 w-3.5" /> to scan
          </span>
        </div>
      </form>
      {error && <p id={`${inputId}-error`} role="alert" className="mt-2 px-1 text-sm text-red">{error}</p>}
      {showExamples && (
        <div className="repo-examples mt-4 flex flex-wrap items-center gap-2 text-[13px]">
          <span className={dark ? "text-[#8d99ad]" : "text-ink-3"}>Or try</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={busy}
              onClick={() => {
                setValue(ex);
                go(ex);
              }}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 font-mono text-[12.5px] transition-colors hover:-translate-y-px",
                dark ? "bg-[#152036] text-[#c9d2e0] ring-1 ring-[#2a3850] hover:ring-[#6e8bff]" : "bg-panel text-ink-2 ring-1 ring-line hover:text-ink hover:ring-ink-3",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`https://github.com/${ex.split("/")[0]}.png?size=40`} alt="" className="h-5 w-5 rounded-full bg-line" loading="lazy" />
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

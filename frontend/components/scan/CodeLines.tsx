"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { githubLine, type Location } from "@/lib/api";
import { cx } from "../ui";

export function CodeLines({ repo, sha, locations, max = 3 }: { repo: string; sha: string; locations: Location[]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? locations : locations.slice(0, max);
  return (
    <div className="overflow-hidden rounded-xl bg-stage ring-1 ring-stage-line">
      {shown.map((l, i) => (
        <a
          key={l.path + l.line + i}
          href={githubLine(repo, sha, l)}
          target="_blank"
          rel="noreferrer"
          className={cx("group block hover:bg-stage-2", i > 0 && "border-t border-stage-line")}
        >
          <div className="flex items-center justify-between gap-3 px-3.5 pt-2.5 font-mono text-[11.5px] text-[#8a94a2]">
            <span className="truncate">
              {l.path}:{l.line}
              {l.scope && l.scope !== "prod" && <span className="ml-2 rounded bg-stage-line px-1.5 py-px text-[10px] text-[#c4ccd6]">{l.scope}</span>}
              {l.strength === "catalog" && <span className="ml-2 rounded bg-stage-line px-1.5 py-px text-[10px] text-[#c4ccd6]">catalog</span>}
            </span>
            <ExternalLink className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          </div>
          <pre className="overflow-x-auto px-3.5 pt-1 pb-2.5 font-mono text-[12.5px] leading-relaxed text-[#e6e9ee]">{l.code}</pre>
        </a>
      ))}
      {locations.length > max && (
        <button onClick={() => setAll(!all)} className="w-full border-t border-stage-line px-3.5 py-2 text-left text-xs font-medium text-[#c4ccd6] hover:bg-stage-2">
          {all ? "Show fewer" : `Show ${locations.length - max} more location${locations.length - max === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}

const ACCENT: Record<string, string> = {
  exploded: "before:bg-red", rerouted: "before:bg-violet", unsupported: "before:bg-orange", ticking: "before:bg-fuse", deprecated: "before:bg-line",
  exploited: "before:bg-red", reachable: "before:bg-red", imported: "before:bg-orange", not_called: "before:bg-line", indirect: "before:bg-line", dev_only: "before:bg-line",
};
const CARD = "relative overflow-hidden rounded-2xl bg-panel shadow-[0_0_0_1px_var(--color-line)] before:absolute before:inset-y-0 before:left-0 before:w-1";


/** The hero's one orchestrated moment: a fuse burns down the gutter to the line that will break. */
const LINES: { n: number; code: React.ReactNode }[] = [
  { n: 44, code: <>      - <K>run</K>: uv sync --dev --all-extras</> },
  { n: 45, code: <> </> },
  { n: 46, code: <>      - <K>name</K>: Run Claude Code</> },
  { n: 47, code: <>        <K>id</K>: claude</> },
  { n: 48, code: <>        <K>uses</K>: <S>anthropics/claude-code-action@28f8362</S></> },
  { n: 49, code: <>        <K>with</K>:</> },
  { n: 50, code: <>          <K>anthropic_api_key</K>: {"${{ secrets.ANTHROPIC_API_KEY }}"}</> },
  { n: 51, code: <>          <K>model</K>: <S>&quot;claude-opus-4-20250514&quot;</S></> },
  { n: 52, code: <>          <K>fallback_model</K>: <S>&quot;claude-3-5-sonnet-20241022&quot;</S></> },
  { n: 53, code: <>          <K>custom_instructions</K>: |</> },
];
const TARGET = 7; // line 51
const LH = 28;

function K({ children }: { children: React.ReactNode }) {
  return <span className="text-[#8ab4ff]">{children}</span>;
}
function S({ children }: { children: React.ReactNode }) {
  return <span className="text-[#ffd28a]">{children}</span>;
}

export function FuseHero() {
  const ty = TARGET * LH + LH / 2 + 14;
  const d = `M 14 2 C 30 40, 4 70, 16 ${ty * 0.45} S 30 ${ty * 0.8}, 18 ${ty - 10} Q 16 ${ty}, 34 ${ty}`;
  return (
    <div className="relative overflow-hidden rounded-[28px] bg-stage p-2 shadow-[0_40px_80px_-40px_rgba(15,20,25,.55)] ring-1 ring-black/5">
      <div className="rounded-[22px] bg-stage-2 ring-1 ring-stage-line">
        {/* window chrome */}
        <div className="flex items-center justify-between border-b border-stage-line px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#3a4450]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#3a4450]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#3a4450]" />
          </div>
          <span className="font-mono text-[12px] text-[#7f8b99]">browser-use/browser-use · .github/workflows/claude.yml</span>
          <span className="hidden font-mono text-[12px] text-[#56616d] sm:inline">123k ★</span>
        </div>

        {/* code + fuse */}
        <div className="relative overflow-x-auto py-3.5 font-mono text-[12.5px] sm:text-[13.5px]">
          <svg className="pointer-events-none absolute top-0 left-0 h-full w-10" viewBox={`0 0 40 ${LINES.length * LH + 28}`} preserveAspectRatio="none" aria-hidden>
            <path d={d} className="fuse-track" fill="none" stroke="#3a4450" strokeWidth="1.6" />
            <path d={d} className="fuse-burn" fill="none" stroke="#ff5a1f" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span
            className="spark pointer-events-none absolute top-0 left-0 block h-3 w-3 rounded-full bg-[#ffb08a] shadow-[0_0_0_3px_rgba(255,90,31,.55),0_0_18px_6px_rgba(255,90,31,.6)]"
            style={{ offsetPath: `path("${d}")` }}
            aria-hidden
          />
          {LINES.map((l, i) => (
            <div key={l.n} className={`relative flex whitespace-pre pr-6 ${i === TARGET || i === TARGET + 1 ? "hit-line" : ""}`} style={{ height: LH, lineHeight: `${LH}px` }}>
              <span className="w-[4.25rem] shrink-0 pr-4 text-right text-[#56616d] select-none">{l.n}</span>
              <span className="text-[#d8dee6]">{l.code}</span>
            </div>
          ))}

          {/* the verdict stamp */}
          <div
            className="stamp-in absolute right-3 hidden w-[15.5rem] rounded-xl bg-panel p-3.5 font-sans text-ink shadow-[0_18px_40px_-12px_rgba(0,0,0,.6)] md:block"
            style={{ top: TARGET * LH + 14 - 64 }}
          >
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-red px-2 py-0.5 text-[11px] font-semibold text-white">Already broken</span>
              <span className="text-[11px] text-ink-3">Anthropic</span>
            </div>
            <p className="mt-2 font-sans text-[13px] leading-snug">
              Both models were <b>shut down</b>: 15 Jun 2026 and 28 Oct 2025.
            </p>
            <p className="mt-1.5 font-sans text-[12px] text-ink-2">Fix: switch to a current Claude model.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

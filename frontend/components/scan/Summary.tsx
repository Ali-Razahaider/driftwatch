"use client";

import { GitCommitHorizontal, RefreshCw, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { compact, timeAgo, type Scan } from "@/lib/api";
import { cx } from "../ui";

const GRADE_COLOR: Record<string, string> = { A: "#12805c", B: "#3f8f4e", C: "#c08a12", D: "#d9660b", F: "#e5372a" };

function GradeRing({ grade, score }: { grade?: string; score?: number }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setP(Math.max(4, score ?? 0)), 120);
    return () => clearTimeout(t);
  }, [score]);
  const r = 34;
  const c = 2 * Math.PI * r;
  const color = GRADE_COLOR[grade || ""] || "#8a94a2";
  return (
    <div className="relative h-[88px] w-[88px] shrink-0">
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--color-line)" strokeWidth="7" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p / 100)}
          style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)" }}
        />
      </svg>
      <span className="display absolute inset-0 flex items-center justify-center text-[2.1rem] font-semibold" style={{ color }}>
        {grade}
      </span>
    </div>
  );
}

function Count({ n }: { n: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 800);
      setV(Math.round(n * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <>{v}</>;
}

export function Summary({ scan, breakCount, onRescan, rescanning }: { scan: Scan; breakCount: number; onRescan: () => void; rescanning: boolean }) {
  const s = scan.summary;
  const metrics = [
    { n: breakCount, label: "will break", tone: breakCount ? "text-red" : "text-ink" },
    ...(s.ignored ? [{ n: s.ignored, label: "silently ignored", tone: "text-orange" }] : []),
    { n: s.exploited || 0, label: "exploited in the wild", tone: s.exploited ? "text-red" : "text-ink" },
    { n: s.not_reachable || 0, label: "no direct usage found", tone: "text-green" },
  ];
  return (
    <section className="feed-line rounded-[28px] bg-panel p-6 shadow-[0_0_0_1px_var(--color-line),0_24px_48px_-36px_rgba(15,20,25,.35)] sm:p-7">
      <div className="flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-center gap-5">
          <GradeRing grade={s.grade} score={s.score} />
          <div className="min-w-0">
            <a href={scan.repo.url} target="_blank" rel="noreferrer" className="font-mono text-[13px] text-ink-3 hover:text-ink">
              {scan.repo.full_name}
            </a>
            <h1 className="display mt-1 text-[1.7rem] font-semibold text-balance sm:text-[2.1rem]">{s.headline}</h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3">
              {scan.repo.stars > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5" aria-hidden /> {compact(scan.repo.stars)}
                </span>
              )}
              {scan.commit_sha && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden /> {scan.commit_sha.slice(0, 7)}
                </span>
              )}
              {scan.finished_at && <span>Scanned {timeAgo(scan.finished_at)}</span>}
              <button onClick={onRescan} disabled={rescanning} className="inline-flex items-center gap-1 hover:text-ink">
                <RefreshCw className={cx("h-3.5 w-3.5", rescanning && "animate-spin")} /> Re-scan
              </button>
            </p>
          </div>
        </div>
        <dl className={cx("grid shrink-0 gap-2", metrics.length > 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
          {metrics.map((m) => (
            <div key={m.label} className="rounded-2xl bg-bg px-4 py-3 text-center xl:min-w-[7.5rem]">
              <dd className={cx("display text-3xl font-semibold tabular-nums", m.tone)}>
                <Count n={m.n} />
              </dd>
              <dt className="mt-0.5 text-[12px] leading-tight text-ink-2">{m.label}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}


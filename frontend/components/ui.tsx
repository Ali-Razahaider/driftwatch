"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { BRAND } from "@/lib/brand";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/** The watch: a dial, a sweep caught mid-turn, and one amber point drifting in from outside. */
export function Mark({ className, dark = false, animated = false }: { className?: string; dark?: boolean; animated?: boolean }) {
  const face = dark ? "#f3f4f0" : "#0f1724";
  const hand = dark ? "#0f1724" : "#f3f4f0";
  return (
    <svg viewBox="0 0 32 32" className={cx("h-7 w-7", className)} aria-hidden>
      <circle cx="15" cy="17" r="13" fill={face} />
      <g className={animated ? "sweep-rot" : undefined} style={{ transformOrigin: "15px 17px" }}>
        <path d="M15 17 L15 4 A13 13 0 0 1 26.26 10.5 Z" fill="#6e8bff" opacity="0.55" />
        <path d="M15 17 L26.26 10.5" stroke={hand} strokeWidth="1.9" strokeLinecap="round" />
      </g>
      <circle cx="15" cy="17" r="1.9" fill={hand} />
      <circle cx="27.2" cy="5.2" r="3.4" fill="#f2a51a" stroke={dark ? "#0f1724" : "#f3f4f0"} strokeWidth="1.6" />
    </svg>
  );
}

export function Logo({ className, dark = false, animated = false }: { className?: string; dark?: boolean; animated?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <Mark dark={dark} animated={animated} />
      <span className={cx("wide text-[19px] font-semibold tracking-[-0.03em]", dark ? "text-white" : "text-ink")}>{BRAND.wordmark}</span>
    </span>
  );
}

type ButtonProps = ComponentProps<"button"> & { variant?: "primary" | "fuse" | "secondary" | "ghost"; busy?: boolean; size?: "md" | "lg" };

const BUTTON = {
  primary: "bg-ink text-white hover:bg-[#1d2738] disabled:bg-ink-3 shadow-[0_1px_0_rgba(255,255,255,.12)_inset,0_1px_2px_rgba(15,20,25,.2)]",
  fuse: "bg-fuse text-white hover:bg-[#2446d8] disabled:bg-ink-3 shadow-[0_1px_0_rgba(255,255,255,.25)_inset,0_1px_2px_rgba(15,20,25,.15)]",
  secondary: "bg-panel text-ink ring-1 ring-line hover:ring-ink-3",
  ghost: "text-ink-2 hover:text-ink hover:bg-line-2",
};

export function Button({ variant = "primary", size = "md", busy, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed",
        size === "lg" ? "px-6 py-3 text-[15px]" : "px-4 py-2 text-sm",
        BUTTON[variant],
        className,
      )}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "primary", className, children, external }: { href: string; variant?: keyof typeof BUTTON; className?: string; children: ReactNode; external?: boolean }) {
  const cls = cx("inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors", BUTTON[variant], className);
  if (external)
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls}>
        {children}
      </a>
    );
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx("h-4 w-4 animate-spin", className)} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const tones = {
    info: "border-blue/20 bg-blue-tint text-[#173f94]",
    error: "border-red/25 bg-red-tint text-red",
    success: "border-green/25 bg-green-tint text-green",
  };
  return <div className={cx("rounded-xl border px-4 py-3 text-sm", tones[tone])}>{children}</div>;
}

export const STATE_META: Record<string, { label: string; cls: string; hint: string }> = {
  rejected: { label: "Rejected by the model", cls: "bg-red-tint text-red border-red/20", hint: "The model returns a 400 error for this request." },
  ignored: { label: "Silently ignored", cls: "bg-orange-tint text-orange border-orange/20", hint: "The request succeeds, but this setting no longer does anything." },
  shape: { label: "Response changed", cls: "bg-orange-tint text-orange border-orange/20", hint: "Your code reads the response in a way the new model breaks." },
  replaced: { label: "Parameter replaced", cls: "bg-violet-tint text-violet border-violet/20", hint: "Still accepted for now; the vendor has a replacement." },
  upgrade: { label: "Breaks on SDK upgrade", cls: "bg-violet-tint text-violet border-violet/20", hint: "Rejected once you upgrade to the vendor's new SDK version." },
  conditional: { label: "Breaks on model switch", cls: "bg-violet-tint text-violet border-violet/20", hint: "Fine today; rejected the moment a newer model is configured." },
  exploded: { label: "Already broken", cls: "bg-red-tint text-red border-red/20", hint: "The vendor has shut this down. Calls fail." },
  rerouted: { label: "Silently rerouted", cls: "bg-violet-tint text-violet border-violet/20", hint: "Retired; requests are quietly served by a different model." },
  unsupported: { label: "Past end of support", cls: "bg-orange-tint text-orange border-orange/20", hint: "Still runs, but gets no security patches and will be blocked." },
  ticking: { label: "Ticking", cls: "bg-orange-tint text-orange border-orange/20", hint: "Scheduled to shut down." },
  deprecated: { label: "Deprecated", cls: "bg-line-2 text-ink-2 border-line", hint: "Deprecated, no shutdown date announced yet." },
  exploited: { label: "Exploited in the wild", cls: "bg-red-tint text-red border-red/20", hint: "On CISA's list of vulnerabilities attackers are actively using." },
  reachable: { label: "Called by your code", cls: "bg-red-tint text-red border-red/20", hint: "Your code calls the vulnerable function." },
  imported: { label: "Imported", cls: "bg-orange-tint text-orange border-orange/20", hint: "Your code imports this package." },
  not_called: { label: "Imported, not called", cls: "bg-line-2 text-ink-2 border-line", hint: "Imported, but the vulnerable function isn't called." },
  indirect: { label: "Not imported by your code", cls: "bg-line-2 text-ink-2 border-line", hint: "Comes in through another package; your code doesn't import it directly." },
  dev_only: { label: "Dev only", cls: "bg-line-2 text-ink-2 border-line", hint: "Only used in development and tests." },
};

export function StateChip({ state, className }: { state: string; className?: string }) {
  const m = STATE_META[state] || { label: state, cls: "bg-line-2 text-ink-2 border-line", hint: "" };
  return (
    <span title={m.hint} className={cx("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold", m.cls, className)}>
      {m.label}
    </span>
  );
}

export function SiteHeader() {
  const path = usePathname();
  const landing = path === "/";
  return (
    <header className={cx("sticky top-0 z-30 border-b backdrop-blur-md", landing ? "border-white/10 bg-stage/85 text-white" : "border-line/70 bg-bg/80")}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link href="/" aria-label={`${BRAND.name} home`}>
          <Logo dark={landing} />
        </Link>
        <nav aria-label="Main navigation" className="flex items-center gap-1 text-[14px]">
          {(landing
            ? [
                ["#problem", "Why"],
                ["#watch", "The Watch"],
                ["#how", "How it works"],
                ["#feed", "Live feed"],
              ]
            : []
          ).map(([h, l]) => (
            <a key={h} href={h} className={cx("hidden rounded-md px-3 py-1.5 font-medium md:inline", landing ? "text-[#c9d2e0] hover:text-white" : "text-ink-2 hover:text-ink")}>
              {l}
            </a>
          ))}
          <Link href="/monitor" aria-current={path === "/monitor" ? "page" : undefined} className={cx("rounded-lg px-3 py-2 font-medium", landing ? "text-[#c9d2e0] hover:text-white" : path === "/monitor" ? "bg-panel text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink")}>
            Monitor
          </Link>
          <a
            href={landing ? "#start" : "/#start"}
            onClick={() => landing && setTimeout(() => document.querySelector<HTMLInputElement>("[data-repo-input]")?.focus(), 450)}
            className={cx("ml-1 inline-flex items-center gap-2 rounded-full px-4 py-2 font-semibold", landing ? "bg-white text-ink hover:bg-[#e6e8e2]" : "bg-ink text-white hover:bg-[#1d2738]")}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-signal" /> <span className="sm:hidden">Scan</span><span className="hidden sm:inline">Scan a repo</span>
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-28 border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6">
        <div>
          <Logo />
          <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-ink-2">
            {BRAND.tagline}. Vendor notices read with{" "}
            <a className="underline decoration-line underline-offset-2 hover:text-ink" href="https://www.olostep.com" target="_blank" rel="noreferrer">
              Olostep
            </a>
            ; vulnerabilities from OSV.dev, CISA KEV and EPSS. Your code is read, never run.
          </p>
        </div>
        <div className="text-[14px]">
          <p className="font-semibold">Product</p>
          <ul className="mt-3 space-y-2 text-ink-2">
            <li><a href="/#watch" className="hover:text-ink">The Watch</a></li>
            <li><a href="/#how" className="hover:text-ink">How it works</a></li>
            <li><Link href="/monitor" className="hover:text-ink">Monitor</Link></li>
          </ul>
        </div>
        <div className="text-[14px]">
          <p className="font-semibold">Sources</p>
          <ul className="mt-3 space-y-2 text-ink-2">
            <li><a href="https://www.cisa.gov/known-exploited-vulnerabilities-catalog" target="_blank" rel="noreferrer" className="hover:text-ink">CISA KEV</a></li>
            <li><a href="https://osv.dev" target="_blank" rel="noreferrer" className="hover:text-ink">OSV.dev</a></li>
            <li><a href="/#feed" className="hover:text-ink">This week on the watch</a></li>
          </ul>
        </div>
      </div>
      <div className="overflow-hidden px-4 sm:px-6" aria-hidden>
        <p className="display mx-auto max-w-6xl translate-y-[18%] text-center text-[19vw] leading-none text-ink/[0.06] select-none lg:text-[13rem]">driftwatch</p>
      </div>
    </footer>
  );
}

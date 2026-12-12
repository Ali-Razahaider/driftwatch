"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 font-semibold tracking-tight text-ink", className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect x="2" y="2" width="28" height="28" rx="7" fill="#15181d" />
        <rect x="7" y="9" width="8" height="14" rx="1.6" fill="#22262d" />
        <rect x="17" y="9" width="8" height="14" rx="1.6" fill="#22262d" />
        <path d="M7 16h18" stroke="#0d0f12" strokeWidth="1.2" />
        <path d="M9.5 12.5h3M19.5 12.5h3" stroke="#f5b83d" strokeWidth="2" strokeLinecap="round" />
        <path d="M9.5 19.5h3M19.5 19.5h3" stroke="#f5b83d" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      </svg>
      <span className="hidden text-[17px] min-[400px]:inline">Defuse</span>
    </span>
  );
}

type ButtonProps = ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost"; busy?: boolean; size?: "md" | "lg" };

const BUTTON = {
  primary: "bg-ink text-white hover:bg-[#232c38] disabled:bg-ink-3",
  secondary: "bg-panel text-ink border border-line hover:border-ink-3",
  ghost: "text-ink-2 hover:text-ink hover:bg-line-2",
};

export function Button({ variant = "primary", size = "md", busy, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed",
        size === "lg" ? "px-5 py-3 text-[15px]" : "px-3.5 py-2 text-sm",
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
  const cls = cx("inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors", BUTTON[variant], className);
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
  return <div className={cx("rounded-lg border px-4 py-3 text-sm", tones[tone])}>{children}</div>;
}

export const STATE_META: Record<string, { label: string; cls: string; hint: string }> = {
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
    <span title={m.hint} className={cx("inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold", m.cls, className)}>
      {m.label}
    </span>
  );
}

const NAV = [
  { href: "/", label: "Scan" },
  { href: "/retirements", label: "Retirements" },
  { href: "/report", label: "Report" },
  { href: "/copilot", label: "Copilot" },
  { href: "/developers", label: "API" },
];

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Defuse home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-0.5 text-[13px] sm:gap-1 sm:text-sm">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" || path.startsWith("/scan") : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cx("rounded-md px-2 py-1.5 font-medium transition-colors sm:px-3", active ? "bg-panel text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-ink-2 hover:text-ink")}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>
          Defuse reads vendor notices with <a className="text-ink-2 underline decoration-line underline-offset-2 hover:text-ink" href="https://www.olostep.com" target="_blank" rel="noreferrer">Olostep</a>. Vulnerability data from OSV.dev, CISA KEV and FIRST EPSS.
        </span>
        <span>Repos are read, never run.</span>
      </div>
    </footer>
  );
}

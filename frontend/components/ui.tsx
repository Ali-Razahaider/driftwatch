"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect x="1" y="1" width="30" height="30" rx="9" fill={dark ? "#ffffff" : "#0f1419"} />
        <path d="M8 22c3-0.5 5-2.5 6.2-5.4S17.6 11 21.5 10.3" fill="none" stroke={dark ? "#0f1419" : "#ffffff"} strokeWidth="2.2" strokeLinecap="round" strokeDasharray="2.6 3" />
        <circle cx="22.6" cy="10.1" r="3.1" fill="#ff5a1f" />
        <circle cx="22.6" cy="10.1" r="1.3" fill="#ffd2bf" />
      </svg>
      <span className={cx("display text-[19px] font-semibold tracking-[-0.03em]", dark ? "text-white" : "text-ink")}>defuse</span>
    </span>
  );
}

type ButtonProps = ComponentProps<"button"> & { variant?: "primary" | "fuse" | "secondary" | "ghost"; busy?: boolean; size?: "md" | "lg" };

const BUTTON = {
  primary: "bg-ink text-white hover:bg-[#25303b] disabled:bg-ink-3 shadow-[0_1px_0_rgba(255,255,255,.12)_inset,0_1px_2px_rgba(15,20,25,.2)]",
  fuse: "bg-fuse text-white hover:bg-[#f04d12] disabled:bg-ink-3 shadow-[0_1px_0_rgba(255,255,255,.25)_inset,0_1px_2px_rgba(15,20,25,.15)]",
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
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 rounded-full bg-panel/85 pr-1.5 pl-4 shadow-[0_0_0_1px_var(--color-line),0_8px_24px_-12px_rgba(15,20,25,.18)] backdrop-blur-md sm:pl-5">
        <Link href="/" aria-label="Defuse home">
          <Logo />
        </Link>
        {path !== "/" && (
          <Link href="/" className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-[#25303b]">
            New scan
          </Link>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 pb-10">
      <p className="mx-auto max-w-6xl px-4 text-center text-[13px] text-ink-3 sm:px-6">
        Defuse reads vendor notices with{" "}
        <a className="text-ink-2 underline decoration-line underline-offset-2 hover:text-ink" href="https://www.olostep.com" target="_blank" rel="noreferrer">
          Olostep
        </a>{" "}
        and checks dependencies against OSV.dev, CISA KEV and EPSS. Your code is read, never run.
      </p>
    </footer>
  );
}

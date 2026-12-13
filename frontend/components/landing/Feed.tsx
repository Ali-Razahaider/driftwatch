"use client";

import { ArrowUpRight } from "lucide-react";
import { cx } from "../ui";
import { shortDate, useSignals, vendorName } from "./signals";

/** Top-of-page bar: the newest real signal. */
export function LiveBar() {
  const data = useSignals();
  const s = data?.signals.find((x) => x.type === "exploited");
  return (
    <div className="border-b border-stage-line bg-stage text-[13px] text-[#c9d2e0]">
      <div className="mx-auto flex h-10 max-w-6xl items-center gap-3 overflow-hidden px-4 sm:px-6">
        <span className="flex shrink-0 items-center gap-1.5 font-semibold text-white">
          <span className="h-1.5 w-1.5 rounded-full bg-breach" /> Live
        </span>
        {s ? (
          <a href={s.url} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:text-white">
            CISA added <span className="font-mono text-white">{s.id}</span> ({(s as { product?: string }).product || s.vendor}) to its exploited-in-the-wild list on {shortDate(s.at)}.{" "}
            <span className="text-[#8d99ad]">Is it in your code?</span>
          </a>
        ) : (
          <span className="text-[#8d99ad]">Watching CISA KEV and vendor notices…</span>
        )}
      </div>
    </div>
  );
}

/** Hero pill: the newest real signal, as a link. */
export function LivePill() {
  const data = useSignals();
  const s = data?.signals.find((x) => x.type === "exploited");
  return (
    <a
      href={s?.url ?? "#feed"}
      target={s ? "_blank" : undefined}
      rel="noreferrer"
      className="rise inline-flex max-w-full items-center gap-2 rounded-full bg-white/5 py-1.5 pr-4 pl-2 text-[13px] text-[#c9d2e0] ring-1 ring-white/10 transition-colors hover:bg-white/10"
    >
      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-breach/15 px-2 py-0.5 font-semibold text-[#ff8b8e]">
        <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-breach" /> Live
      </span>
      <span className="truncate">
        {s ? (
          <>
            CISA added <span className="font-mono text-white">{s.id}</span> ({(s as { product?: string }).product || s.vendor}) on {shortDate(s.at)}
          </>
        ) : (
          "Watching CISA KEV and vendor notices"
        )}
      </span>
    </a>
  );
}

/** "This week on the watch": both feeds side by side. */
export function Feed() {
  const data = useSignals();
  const exploited = (data?.signals ?? []).filter((s) => s.type === "exploited").slice(0, 8);
  const upcoming = data?.upcoming ?? [];
  return (
    <div className="grid gap-px overflow-hidden rounded-[20px] bg-line ring-1 ring-line md:grid-cols-2">
      <Column title="Newly exploited" sub="Added to CISA's Known Exploited Vulnerabilities catalog" dot="bg-breach">
        {exploited.map((s) => (
          <Row key={s.id} href={s.url} id={s.id} title={label(s.vendor, (s as { product?: string }).product)} meta={shortDate(s.at)} />
        ))}
      </Column>
      <Column title="Retiring soon" sub="Scheduled shutdowns from vendor notices, quote-verified" dot="bg-signal">
        {upcoming.map((u) => (
          <Row
            key={u.id}
            href={u.url}
            id={u.id}
            title={`${vendorName(u.vendor)}${u.replacement ? ` · move to ${u.replacement}` : ""}`}
            meta={u.days === 0 ? "today" : `${u.days}d`}
            hot={u.days <= 7}
          />
        ))}
      </Column>
    </div>
  );
}

function Column({ title, sub, dot, children }: { title: string; sub: string; dot: string; children: React.ReactNode }) {
  return (
    <div className="bg-panel p-5 sm:p-6">
      <p className="flex items-center gap-2 text-[15px] font-semibold">
        <span className={cx("h-2 w-2 rounded-full", dot)} /> {title}
      </p>
      <p className="mt-1 text-[13px] text-ink-3">{sub}</p>
      <ul className="mt-4 divide-y divide-line-2">{children}</ul>
    </div>
  );
}

function Row({ href, id, title, meta, hot }: { href: string; id: string; title: string; meta: string; hot?: boolean }) {
  return (
    <li>
      <a href={href} target="_blank" rel="noreferrer" className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
        <span className="min-w-0">
          <span className="block truncate font-mono text-[13px] text-ink">{id}</span>
          <span className="block truncate text-[12.5px] text-ink-2">{title}</span>
        </span>
        <span className={cx("flex items-center gap-1 text-[12.5px] tabular-nums", hot ? "font-semibold text-orange" : "text-ink-3")}>
          {meta}
          <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
        </span>
      </a>
    </li>
  );
}

function label(vendor: string, product?: string) {
  const v = vendorName(vendor);
  if (!product) return v;
  return product.toLowerCase().startsWith(v.toLowerCase()) ? product : `${v} ${product}`;
}

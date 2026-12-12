import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24">
      <p className="display text-6xl font-semibold text-ink-3">404</p>
      <h1 className="display mt-4 text-4xl font-semibold">This page has been shut down.</h1>
      <p className="mt-3 text-ink-2">The link may be wrong, or the scan it pointed to no longer exists.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white">Scan a repo</Link>
      </div>
    </div>
  );
}

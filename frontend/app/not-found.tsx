import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24">
      <p className="font-board text-2xl font-semibold text-ink-3">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">This page has departed.</h1>
      <p className="mt-3 text-ink-2">The link may be wrong, or the scan it pointed to no longer exists.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className="rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white">Scan a repo</Link>
        <Link href="/retirements" className="rounded-lg border border-line bg-panel px-4 py-2 text-sm font-semibold">Browse retirements</Link>
      </div>
    </div>
  );
}

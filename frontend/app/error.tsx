"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="mx-auto max-w-xl px-4 py-24">
      <h1 className="text-3xl font-semibold tracking-tight">This page failed to load.</h1>
      <p className="mt-3 text-ink-2">The API may be restarting. Try again in a few seconds.</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-ink-3">Reference: {error.digest}</p>}
      <button onClick={reset} className="mt-6 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white">Try again</button>
    </div>
  );
}

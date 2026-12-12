"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Notice, Spinner } from "@/components/ui";
import { api, type Scan } from "@/lib/api";

/** Stable per-repo URL (used by README badges): opens the latest report, or starts the first scan. */
export default function RepoRedirect() {
  const { owner, name } = useParams<{ owner: string; name: string }>();
  const router = useRouter();
  const [err, setErr] = useState("");
  useEffect(() => {
    api<Scan>(`/api/repos/${owner}/${name}`)
      .then((s) => router.replace(`/scan/${s.id}`))
      .catch(() =>
        api<{ id: string }>("/api/scans", { method: "POST", body: JSON.stringify({ repo: `${owner}/${name}` }) })
          .then((r) => router.replace(`/scan/${r.id}`))
          .catch((e) => setErr(e instanceof Error ? e.message : "Couldn't open this repo.")),
      );
  }, [owner, name, router]);
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      {err ? <Notice tone="error">{err}</Notice> : <Spinner className="mx-auto text-ink-3" />}
    </div>
  );
}

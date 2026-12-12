"use client";

import { KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyField } from "@/components/Report";
import { Button, Notice } from "@/components/ui";
import { api } from "@/lib/api";

const SECTIONS = [
  ["auth", "Authentication"],
  ["scans", "Scans"],
  ["retirements", "Retirements"],
  ["watches", "Watches and webhooks"],
  ["chat", "Copilot"],
  ["ci", "Fail CI on time bombs"],
  ["badge", "README badge"],
];

export default function Developers() {
  const [origin, setOrigin] = useState("https://defuse.example");
  useEffect(() => {
    setOrigin(window.location.origin);
    document.title = "API · Defuse";
  }, []);

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav className="hidden lg:block">
        <ul className="sticky top-20 space-y-1 text-sm">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-md px-2 py-1 text-ink-2 hover:bg-line-2 hover:text-ink">
                {label}
              </a>
            </li>
          ))}
          <li>
            <a href="/api/docs" className="block rounded-md px-2 py-1 text-ink-2 hover:bg-line-2 hover:text-ink">
              OpenAPI reference
            </a>
          </li>
        </ul>
      </nav>

      <div className="min-w-0 max-w-3xl">
        <h1 className="text-[2.2rem] leading-tight font-semibold tracking-tight">Defuse API</h1>
        <p className="mt-3 leading-relaxed text-ink-2">
          Run scans from CI, query the retirement dataset, get webhooks when a watched repo picks up a new time bomb, and talk to Copilot from your own tools.
          JSON over HTTPS, one API key.
        </p>

        <KeyForm />

        <Doc id="auth" title="Authentication">
          <p>Send your key as a bearer token. Keys start with <code>dfs_</code> and are limited to 600 requests per hour.</p>
          <Code>{`curl ${origin}/api/v1/retirements?window=upcoming \\
  -H "Authorization: Bearer $DEFUSE_KEY"`}</Code>
        </Doc>

        <Doc id="scans" title="Scans">
          <p>Start a scan of a public GitHub repo, then poll until <code>status</code> is <code>done</code>. Most scans finish in 5–90 seconds.</p>
          <Code>{`curl -X POST ${origin}/api/v1/scans \\
  -H "Authorization: Bearer $DEFUSE_KEY" -H "Content-Type: application/json" \\
  -d '{"repo": "vercel/ai"}'
# → {"id": "Xk2p9QwLm1", "status": "queued", "status_url": "/api/v1/scans/Xk2p9QwLm1"}

curl ${origin}/api/v1/scans/Xk2p9QwLm1 -H "Authorization: Bearer $DEFUSE_KEY"`}</Code>
          <p>The response includes a <code>summary</code> (grade, headline, counts, next time bomb) and every <code>finding</code>:</p>
          <Code>{`{
  "category": "break",              // or "security"
  "state": "exploded",              // exploded | rerouted | unsupported | ticking
                                    // exploited | reachable | imported | indirect | dev_only
  "severity": "critical",
  "identifier": "claude-3-5-sonnet-20240620",
  "deadline": "2025-10-28",
  "fix": "Switch to claude-sonnet-5-5",
  "quote": "…verbatim text from the vendor's page…",
  "source_url": "https://docs.anthropic.com/…",
  "locations": [{"path": "agents/anthropic_agent.py", "line": 31, "code": "model_id: str = \\"claude-3-5-sonnet-20240620\\""}]
}`}</Code>
        </Doc>

        <Doc id="retirements" title="Retirements">
          <p>The dataset behind every scan: retiring AI models, runtimes and CI actions, each with its shutdown date and a verified vendor quote.</p>
          <Code>{`GET /api/v1/retirements?q=gpt-4&platform=openai&window=upcoming|past&limit=500`}</Code>
          <p>
            Platforms: <code>openai</code>, <code>anthropic</code>, <code>gemini-api</code>, <code>vertex-ai</code>, <code>mistral</code>, <code>cohere</code>, <code>groq</code>,{" "}
            <code>aws-bedrock</code>, <code>aws-lambda</code>, <code>github-actions</code>.
          </p>
        </Doc>

        <Doc id="watches" title="Watches and webhooks">
          <p>Defuse re-scans a watched repo every day and posts only findings that are new since the last scan. Channels: <code>webhook</code>, <code>slack</code>, <code>gchat</code>.</p>
          <Code>{`curl -X POST ${origin}/api/v1/watches \\
  -H "Authorization: Bearer $DEFUSE_KEY" -H "Content-Type: application/json" \\
  -d '{"repo": "acme/api", "channel": "webhook", "url": "https://acme.dev/hooks/defuse"}'
# → {"id": "…", "signing_secret": "…"}`}</Code>
          <p>Webhook requests carry <code>X-Defuse-Signature: sha256=…</code>, an HMAC of the raw body with your signing secret. Verify it before trusting the payload:</p>
          <Code>{`import hmac, hashlib

def verify(raw_body: bytes, header: str, secret: str) -> bool:
    expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header)`}</Code>
        </Doc>

        <Doc id="chat" title="Copilot">
          <p>Ask the agent anything about your stack. The response is a Server-Sent Events stream: <code>step</code> and <code>step_done</code> for each tool call, <code>delta</code> for answer text, then <code>sources</code> and <code>done</code>.</p>
          <Code>{`curl -N -X POST ${origin}/api/v1/chat \\
  -H "Authorization: Bearer $DEFUSE_KEY" -H "Content-Type: application/json" \\
  -d '{"message": "Which Gemini models retire before March?"}'`}</Code>
        </Doc>

        <Doc id="ci" title="Fail CI on time bombs">
          <p>Block merges that ship code calling a retired API. Add this job to a GitHub Actions workflow:</p>
          <Code>{`- name: Defuse scan
  env:
    DEFUSE_KEY: \${{ secrets.DEFUSE_KEY }}
  run: |
    id=$(curl -s -X POST ${origin}/api/v1/scans -H "Authorization: Bearer $DEFUSE_KEY" \\
      -H "Content-Type: application/json" -d "{\\"repo\\": \\"$GITHUB_REPOSITORY\\"}" | jq -r .id)
    for i in $(seq 1 60); do
      r=$(curl -s ${origin}/api/v1/scans/$id -H "Authorization: Bearer $DEFUSE_KEY")
      [ "$(echo $r | jq -r .status)" = "done" ] && break; sleep 5
    done
    echo "$r" | jq -r .summary.headline
    test "$(echo $r | jq '.summary.exploded + .summary.exploited')" = "0"`}</Code>
        </Doc>

        <Doc id="badge" title="README badge">
          <p>Show your grade in your README. The badge updates whenever the repo is re-scanned.</p>
          <Code>{`[![Defuse](${origin}/api/badge/OWNER/REPO.svg)](${origin}/repo/OWNER/REPO)`}</Code>
        </Doc>
      </div>
    </div>
  );
}

function KeyForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [err, setErr] = useState("");
  return (
    <section className="mt-8 rounded-xl border border-line bg-panel p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <KeyRound className="h-4 w-4" /> Get an API key
      </h2>
      {key ? (
        <div className="mt-3 space-y-3">
          <CopyField label="Your API key (shown once, store it now)" value={key} />
          <Notice tone="success">Key created. Use it as a bearer token.</Notice>
        </div>
      ) : (
        <form
          className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr("");
            try {
              const r = await api<{ api_key: string }>("/api/keys", { method: "POST", body: JSON.stringify({ name, email }) });
              setKey(r.api_key);
            } catch (e2) {
              setErr(e2 instanceof Error ? e2.message : "Couldn't create a key.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" className="rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-ink-3" />
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className="rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-ink-3" />
          <Button type="submit" busy={busy}>
            Create key
          </Button>
        </form>
      )}
      {err && <p className="mt-2 text-sm text-red">{err}</p>}
    </section>
  );
}

function Doc({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-12 scroll-mt-20">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="md mt-3 text-[15px] leading-relaxed text-ink-2">{children}</div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre>
      <code>{children}</code>
    </pre>
  );
}

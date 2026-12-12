export type Location = { path: string; line: number; code: string; scope?: string; strength?: string; symbol?: string };

export type Vuln = {
  id: string;
  cves: string[];
  summary: string;
  severity: string;
  cvss: number | null;
  epss: number;
  kev: boolean;
  kev_info: { added?: string; name?: string; ransomware?: boolean } | null;
  fixed: string[];
  verdict: string;
  plain: string;
  affected_when: string;
  symbols: string[];
  symbol_locations: Location[];
  quote: string;
  url: string;
};

export type Finding = {
  id: number;
  is_new?: boolean;
  category: "break" | "security";
  state: string;
  severity: string;
  title: string;
  identifier: string;
  vendor: string;
  deadline: string | null;
  fix: string;
  quote: string;
  source_url: string;
  locations: Location[];
  details: {
    kind?: string;
    behavior?: string;
    scope?: string;
    hardcoded?: boolean;
    days_left?: number | null;
    platform_label?: string;
    occurrences?: number;
    package?: string;
    version?: string;
    ecosystem?: string;
    dev?: boolean;
    direct?: boolean;
    imported?: boolean;
    manifests?: string[];
    vulns?: Vuln[];
    advisory_severity?: string;
    scope_note?: string;
    param?: string;
    models?: string[];
    effect?: string;
    rule?: string;
    replacement?: string;
    sdk_version?: string | null;
  };
};

export type Summary = {
  grade?: string;
  score?: number;
  headline?: string;
  bombs?: number;
  exploded?: number;
  rerouted?: number;
  unsupported?: number;
  ticking?: number;
  breaks_other?: number;
  next_bomb?: { identifier: string; days_left: number; date: string; vendor: string } | null;
  first_exploded?: { identifier: string; vendor: string; date: string | null } | null;
  vulnerable_packages?: number;
  exploited?: number;
  reachable?: number;
  rejected?: number;
  ignored?: number;
  contracts?: number;
  imported?: number;
  not_reachable?: number;
};

export type Scan = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  stage: string;
  error: string | null;
  repo: { full_name: string; stars: number; description: string; url: string };
  commit_sha: string;
  summary: Summary;
  stats: { files?: number; packages?: number; ecosystems?: string[]; manifests?: { path: string; ecosystem: string; packages: number }[]; seconds?: number; deprecations_checked?: number };
  created_at: string | null;
  finished_at: string | null;
  findings?: Finding[];
  previous_scan?: { id: string; finished_at: string | null; grade?: string } | null;
  diff?: { new: number; resolved: number };
  queue_ahead?: number;
};

export type Retirement = {
  identifier: string;
  vendor: string;
  platform: string;
  kind: string;
  status: string;
  behavior: string;
  shutdown_on: string | null;
  announced_on: string | null;
  replacement: string;
  quote: string;
  verified: boolean;
  source_url: string;
};

export type ScanEvent = { id: number; agent: string; level: string; message: string; ts: string; data?: Record<string, unknown> };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    credentials: "same-origin",
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
      else if (Array.isArray(body.detail)) msg = body.detail.map((d: { msg: string }) => d.msg).join(", ");
    } catch {}
    throw new ApiError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

/** Server-side fetch (route handlers / server components / OG images). */
export function serverApiBase(): string {
  return process.env.API_INTERNAL_URL || "http://localhost:8002";
}

export const PLATFORM_LABEL: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  "gemini-api": "Gemini API",
  "vertex-ai": "Vertex AI",
  mistral: "Mistral",
  cohere: "Cohere",
  groq: "Groq",
  "aws-bedrock": "Bedrock",
  "aws-lambda": "AWS Lambda",
  "github-actions": "GitHub Actions",
  python: "Python",
  nodejs: "Node.js",
};

export function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso + "T00:00:00Z").getTime();
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((d - today) / 86400000);
}

export function departureStatus(r: Pick<Retirement, "shutdown_on" | "behavior">): { label: string; cls: string } {
  const d = daysUntil(r.shutdown_on);
  if (d === null) return { label: "DEPRECATED", cls: "status-scheduled" };
  if (d <= 0) return { label: r.behavior === "reroute" ? "REROUTED" : "DEPARTED", cls: "status-departed" };
  if (d <= 30) return { label: "FINAL CALL", cls: "status-final" };
  if (d <= 90) return { label: "BOARDING", cls: "status-boarding" };
  return { label: "SCHEDULED", cls: "status-scheduled" };
}

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!iso) return "—";
  return new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function compact(n: number | undefined): string {
  if (!n) return "0";
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
}

export function githubLine(repo: string, sha: string, loc: Location): string {
  return `https://github.com/${repo}/blob/${sha || "HEAD"}/${loc.path}#L${loc.line}`;
}

/** Vendor quotes are often a markdown table row; render cells as "a · b · c". */
export function cleanQuote(q: string): string {
  const t = q.trim();
  if (t.startsWith("|") || (t.match(/\|/g) || []).length >= 2) {
    return t
      .split("|")
      .map((c) => c.replace(/[`*]/g, "").trim())
      .filter(Boolean)
      .join(" · ");
  }
  return t.replace(/[`*]/g, "").replace(/\s+/g, " ");
}

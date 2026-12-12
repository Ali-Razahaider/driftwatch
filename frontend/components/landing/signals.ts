"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export type Exploited = { type: "exploited"; id: string; title: string; vendor: string; product: string; at: string; ransomware?: boolean; url: string };
export type Retirement = { type: "retirement"; id: string; title: string; vendor: string; at: string; url: string };
export type Upcoming = { type: "retiring"; id: string; vendor: string; date: string; days: number; replacement: string; url: string };
export type Signals = { signals: (Exploited | Retirement)[]; retiring_90d: number; upcoming: Upcoming[] };

const VENDOR: Record<string, string> = { google: "Google", openai: "OpenAI", anthropic: "Anthropic", mistral: "Mistral", cohere: "Cohere", groq: "Groq", aws: "AWS", github: "GitHub" };
export const vendorName = (v: string) => VENDOR[v?.toLowerCase()] ?? v;

let cache: Promise<Signals> | null = null;

/** The live state of the world: newly exploited CVEs and upcoming retirements (one request per page). */
export function useSignals(limit = 30) {
  const [data, setData] = useState<Signals | null>(null);
  useEffect(() => {
    cache ??= api<Signals>(`/api/signals?limit=${limit}`).catch(() => ({ signals: [], retiring_90d: 0, upcoming: [] }));
    let live = true;
    cache.then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [limit]);
  return data;
}

export function daysAgo(at: string): number {
  const t = new Date(at.length <= 10 ? `${at}T12:00:00Z` : at).getTime();
  return Math.max(0, Math.round((Date.now() - t) / 86_400_000));
}

export function shortDate(at: string): string {
  return new Date(at.length <= 10 ? `${at}T12:00:00Z` : at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

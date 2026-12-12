import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/ui";
import "./globals.css";

const ui = Geist({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const code = Geist_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:8090"),
  title: { default: `${BRAND.name} — your LLM calls are dependencies. Nothing checks them.`, template: `%s · ${BRAND.name}` },
  description: `${BRAND.name} reads every call to OpenAI, Anthropic and Gemini in your repo and tells you which will be rejected, which settings are silently ignored, and which models are being retired, with the vendor's words and the fix.`,
  openGraph: { type: "website", siteName: BRAND.name },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${ui.variable} ${code.variable}`}>
      <body className="min-h-dvh bg-bg text-ink">
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/ui";
import "./globals.css";

const ui = Archivo({ subsets: ["latin"], variable: "--font-ui", display: "swap", axes: ["wdth"] });
const code = Geist_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:8090"),
  title: { default: `${BRAND.name}: know what breaks before it breaks`, template: `%s · ${BRAND.name}` },
  description: `${BRAND.name} is a team of agents that watches the models, runtimes and packages your repos depend on, and tells engineering and security which change will cause an outage or a breach, at the exact line, before it happens.`,
  openGraph: { type: "website", siteName: BRAND.name },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${ui.variable} ${code.variable}`}>
      <body className="min-h-dvh bg-bg text-ink">
        <a href="#main-content" className="skip-link">Skip to content</a>
        <SiteHeader />
        <main id="main-content" tabIndex={-1}>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Instrument_Sans, Inter, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { PrimaryNav } from "@/features/shared/PrimaryNav";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Overgive — Find where your AI agents give away too much, together.",
    template: "%s | Overgive",
  },
  description:
    "Find where your AI agents give away too much, together. Test discount, refund and support credit rules before launch, and check past orders locally in your browser.",
  openGraph: {
    title: "Overgive — Pre-launch AI agent giveaway test",
    description:
      "Find where your AI agents give away too much, together. Test discount, refund and support credit rules before launch, and check past orders locally in your browser.",
    type: "website",
    siteName: "Overgive",
  },
  twitter: {
    card: "summary_large_image",
    title: "Overgive — Pre-launch AI agent giveaway test",
    description: "Find where your AI agents give away too much, together.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-screen flex-col antialiased">
        <div className="cf-scroll-progress" aria-hidden="true" />

        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[var(--z-skip)] focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:text-[var(--accent-ink)]"
        >
          Skip to content
        </a>

        <header
          className="relative z-[var(--z-header)] border-b"
          style={{
            backgroundColor: "var(--surface-panel)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="cf-container flex items-center justify-between gap-4 py-2.5">
            <Link
              href="/"
              className="cf-link cf-font-display text-base font-semibold tracking-tight"
              style={{ color: "var(--ink-primary)" }}
            >
              Overgive
            </Link>
            <PrimaryNav />
          </div>
        </header>

        <main id="main-content" className="flex-1">
          {children}
        </main>

        <footer
          className="border-t py-6 text-sm"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--ink-secondary)",
          }}
        >
          <div className="cf-container flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-[65ch]">
              Profit equals list price minus product cost minus giveaways. Shipping, payment fees, tax and ads are excluded.
            </p>
            <nav aria-label="Legal" className="flex items-center gap-3">
              <Link href="/privacy" className="cf-nav-link text-sm">
                Privacy
              </Link>
              <Link href="/terms" className="cf-nav-link text-sm">
                Terms
              </Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}

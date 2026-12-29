import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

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
    <html lang="en">
      <body className="flex min-h-screen flex-col antialiased">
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
            boxShadow: "var(--shadow-header)",
          }}
        >
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <Link
              href="/"
              className="cf-link text-base font-semibold tracking-tight"
              style={{ color: "var(--ink-primary)" }}
            >
              Overgive
            </Link>
            <nav aria-label="Primary" className="flex items-center gap-2">
              <Link href="/agent-test" className="cf-btn cf-btn-ghost text-sm">
                Agent test
              </Link>
              <Link href="/leak-report" className="cf-btn cf-btn-ghost text-sm">
                Check past orders
              </Link>
            </nav>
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
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <p>
              Profit equals list price minus product cost minus giveaways. Shipping, payment fees, tax and ads are excluded.
            </p>
            <nav aria-label="Legal" className="flex items-center gap-3">
              <Link href="/privacy" className="cf-link underline underline-offset-4">
                Privacy
              </Link>
              <Link href="/terms" className="cf-link underline underline-offset-4">
                Terms
              </Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}

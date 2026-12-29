import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Overgive handles order files, agent instructions, rate limiting and error reports.",
};

export default function PrivacyPage() {
  return (
    <div className="cf-container py-10 sm:py-12">
      <div className="cf-grid">
        <div className="col-span-12 lg:col-span-8">
          <h1 className="cf-heading-1">Privacy policy</h1>
          <p className="cf-prose mt-3" style={{ color: "var(--ink-secondary)" }}>
            This policy describes the exact data flow implemented in Overgive.
          </p>

          <div className="mt-8 space-y-6">
            <section>
              <h2 className="cf-heading-3">1. Past order CSV files stay in your browser</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                When you use Check past orders, your orders.csv and giveaways.csv files are read and analyzed inside a browser Web Worker in memory only. Overgive never uploads order files to any server, never logs row contents, and never saves merchant files in localStorage, IndexedDB or cookies. Closing or refreshing the tab clears your file data.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">2. Agent instructions and live replay</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                When you choose to extract rules with AI or run a live agent replay, the pasted agent instructions, invented replay events and simulated fake-shop results are sent to our server route and forwarded to the Anthropic Claude API. Do not paste customer names, emails, phone numbers, addresses or real order files into the agent instructions box. Our server does not store or log rule text, replay events or fake-shop results; it logs only a random request ID, HTTP status, duration and token count.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">3. Sample demos work offline</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                Testing the sample agents and viewing the sample leak report run locally in your browser without sending any data to an AI provider.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">4. Rate limiting, cookies and analytics</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                Server AI routes use expiring rate-limit counters (per IP address and daily total) stored in Upstash Redis when configured. Those counters hold no merchant data or rule text. Overgive uses no user accounts, no database, no analytics scripts, no remote fonts and no non-essential cookies.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">5. Error monitoring</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                When Sentry error reporting is configured, Overgive keeps session replay and breadcrumbs disabled and constructs outgoing events from a strict allowlist: error type, stack file and line (without query or hash strings), release and environment. Error messages, nested cause messages, tags, extra fields, request data, user data and local variables are never sent.
              </p>
            </section>
          </div>

          <div className="mt-8">
            <Link href="/" className="cf-btn cf-btn-secondary">
              Back to Start
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

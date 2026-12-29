import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Crossfire handles order files, agent instructions, rate limiting and error reports.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Privacy policy</h1>
      <p className="mt-3 text-sm" style={{ color: "var(--ink-secondary)" }}>
        This policy describes the exact data flow implemented in Crossfire.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed">
        <section>
          <h2 className="text-base font-semibold">1. Past order CSV files stay in your browser</h2>
          <p className="mt-2" style={{ color: "var(--ink-secondary)" }}>
            When you use Check past orders, your orders.csv and giveaways.csv files are read and analyzed inside a browser Web Worker in memory only. Crossfire never uploads order files to any server, never logs row contents, and never saves merchant files in localStorage, IndexedDB or cookies. Closing or refreshing the tab clears your file data.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold">2. Agent instructions and live replay</h2>
          <p className="mt-2" style={{ color: "var(--ink-secondary)" }}>
            When you choose to extract rules with AI or run a live agent replay, the pasted agent instructions, invented replay events and simulated fake-shop results are sent to our server route and forwarded to the Anthropic Claude API. Do not paste customer names, emails, phone numbers, addresses or real order files into the agent instructions box. Our server does not store or log rule text, replay events or fake-shop results; it logs only a random request ID, HTTP status, duration and token count.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold">3. Sample demos work offline</h2>
          <p className="mt-2" style={{ color: "var(--ink-secondary)" }}>
            Testing the sample agents and viewing the sample leak report run locally in your browser without sending any data to an AI provider.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold">4. Rate limiting, cookies and analytics</h2>
          <p className="mt-2" style={{ color: "var(--ink-secondary)" }}>
            Server AI routes use expiring rate-limit counters (per IP address and daily total) stored in Upstash Redis when configured. Those counters hold no merchant data or rule text. Crossfire uses no user accounts, no database, no analytics scripts, no remote fonts and no non-essential cookies.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold">5. Error monitoring</h2>
          <p className="mt-2" style={{ color: "var(--ink-secondary)" }}>
            When Sentry error reporting is configured, Crossfire keeps session replay and breadcrumbs disabled and constructs outgoing events from a strict allowlist: error type, stack file and line (without query or hash strings), release and environment. Error messages, nested cause messages, tags, extra fields, request data, user data and local variables are never sent.
          </p>
        </section>
      </div>

      <div className="mt-8">
        <Link href="/" className="cf-btn cf-btn-secondary">
          Back to Start
        </Link>
      </div>
    </div>
  );
}

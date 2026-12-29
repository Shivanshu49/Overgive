import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Use",
  description:
    "Scope and honest limits of Overgive pre-launch agent checks and past-order leak reports.",
};

export default function TermsPage() {
  return (
    <div className="cf-container py-10 sm:py-12">
      <div className="cf-grid">
        <div className="col-span-12 lg:col-span-8">
          <h1 className="cf-heading-1">Terms of use</h1>
          <p className="cf-prose mt-3" style={{ color: "var(--ink-secondary)" }}>
            Overgive is a pre-launch testing and analysis tool for online shops. Review these limits before making policy decisions.
          </p>

          <div className="mt-8 space-y-6">
            <section>
              <h2 className="cf-heading-3">1. Scope of profit calculations</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                Profit in Overgive means list price minus product cost minus giveaways (discounts, refunds and used credits). It does not include shipping, payment processing fees, tax, accounting adjustments or advertising spend.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">2. No guarantee that rules are leak-free</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                Loss-path search checks only the rules you confirm, the events you select, up to the configured step limit and state limit. Passing a check within those limits does not guarantee that no leak is possible outside them.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">3. Suggestions only — no live shop enforcement</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                Overgive suggests a shared per-order budget and does not connect to or modify any live shop, payment processor or customer account. You are responsible for reviewing legal duties (such as mandatory refunds) before changing any store policy.
              </p>
            </section>

            <section>
              <h2 className="cf-heading-3">4. Your responsibility for uploaded files</h2>
              <p className="cf-prose mt-2" style={{ color: "var(--ink-secondary)" }}>
                Remove personal customer identifiers (names, emails, phone numbers, addresses) before loading order files or pasting instructions. Use anonymous customer IDs only.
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

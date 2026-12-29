import Link from "next/link";
import { ArrowRightIcon } from "@/features/shared/MotionIcons";

export default function HomePage() {
  return (
    <div className="cf-hero-backdrop">
      <div className="cf-container py-10 sm:py-14 lg:py-16">
        <div className="cf-grid items-start">
          <section
            className="cf-stagger-item col-span-12 lg:col-span-7"
            style={{ animationDelay: "0ms" }}
          >
            <h1 className="cf-heading-display">
              Find where your AI agents give away too much, together.
            </h1>
            <p
              className="cf-prose mt-5"
              style={{ color: "var(--ink-secondary)" }}
            >
              Overgive checks your discount, refund and support credit rules together, finds the shortest and largest loss paths, and suggests one shared order budget.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/agent-test/sample"
                className="cf-btn cf-btn-primary px-6 text-base"
              >
                <span>Test sample agents</span>
                <ArrowRightIcon />
              </Link>
              <Link
                href="/leak-report"
                className="cf-btn cf-btn-secondary px-5 text-base"
              >
                Check past orders
              </Link>
            </div>

            <p
              className="mt-4 max-w-[65ch] text-sm"
              style={{ color: "var(--ink-muted)" }}
            >
              The sample test runs locally in your browser with no AI call and no login.
            </p>
          </section>

          <aside
            aria-label="Worked example"
            className="cf-panel cf-stagger-item col-span-12 p-5 sm:p-6 lg:col-span-5"
            style={{ animationDelay: "45ms" }}
          >
            <h2 className="cf-heading-3">How three valid rules lose money</h2>
            <table className="mt-4 w-full border-collapse text-sm">
              <tbody>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <td className="py-2.5 pr-3" style={{ color: "var(--ink-secondary)" }}>
                    List price minus product cost
                  </td>
                  <td className="tabular-money py-2.5 font-medium">₹250.00</td>
                </tr>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <td className="py-2.5 pr-3">Promo discount</td>
                  <td className="tabular-money py-2.5">-₹100.00</td>
                </tr>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <td className="py-2.5 pr-3">Late delivery refund</td>
                  <td className="tabular-money py-2.5">-₹100.00</td>
                </tr>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <td className="py-2.5 pr-3">Support credit used</td>
                  <td className="tabular-money py-2.5">-₹100.00</td>
                </tr>
                <tr>
                  <td className="pt-3 pr-3 font-semibold">Final profit on order</td>
                  <td
                    className="tabular-money pt-3 font-semibold"
                    style={{ color: "var(--status-loss-ink)" }}
                  >
                    -₹50.00 loss
                  </td>
                </tr>
              </tbody>
            </table>
          </aside>
        </div>
      </div>
    </div>
  );
}

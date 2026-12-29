import Link from "next/link";
import { ArrowRightIcon } from "@/features/shared/MotionIcons";

export default function NotFoundPage() {
  return (
    <div className="cf-container py-14 sm:py-16">
      <div className="cf-grid">
        <div className="col-span-12 lg:col-span-8">
          <h1 className="cf-heading-1">Page not found</h1>
          <p className="cf-prose mt-3" style={{ color: "var(--ink-secondary)" }}>
            The page you requested does not exist. Start from the sample agent test or the home page.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/agent-test/sample" className="cf-btn cf-btn-primary">
              <span>Test sample agents</span>
              <ArrowRightIcon />
            </Link>
            <Link href="/" className="cf-btn cf-btn-secondary">
              Go to Start
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

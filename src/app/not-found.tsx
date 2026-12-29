import Link from "next/link";
import { ArrowRightIcon } from "@/features/shared/MotionIcons";

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Page not found</h1>
      <p className="mt-3 text-base" style={{ color: "var(--ink-secondary)" }}>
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
  );
}

"use client";

import Link from "next/link";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="cf-container py-14 sm:py-16">
      <div className="cf-grid">
        <div
          className="cf-status-card col-span-12 p-6 sm:p-8 lg:col-span-8"
          data-tone="loss"
          role="alert"
        >
          <h1 className="cf-heading-1">Something went wrong</h1>
          <p className="cf-prose mt-3" style={{ color: "var(--ink-secondary)" }}>
            Overgive could not finish this view. Try again or return to the Start
            screen. Any uploaded CSV data remains in your browser only.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              className="cf-btn cf-btn-primary"
              onClick={() => reset()}
            >
              Try again
            </button>
            <Link href="/" className="cf-btn cf-btn-secondary">
              Go to Start
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

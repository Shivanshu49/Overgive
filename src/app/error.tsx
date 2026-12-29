"use client";

import Link from "next/link";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="cf-panel cf-elevated p-6 sm:p-8" role="alert">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          Something went wrong
        </h1>
        <p className="mt-3 text-base" style={{ color: "var(--ink-secondary)" }}>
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
  );
}

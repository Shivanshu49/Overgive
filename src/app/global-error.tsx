"use client";

import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          backgroundColor: "#f8f8f6",
          color: "#14171a",
        }}
      >
        <main
          role="alert"
          style={{
            maxWidth: "560px",
            width: "100%",
            backgroundColor: "#ffffff",
            border: "1px solid #dce0e4",
            borderRadius: "10px",
            padding: "28px",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "24px", fontWeight: 600 }}>
            Something went wrong
          </h1>
          <p style={{ marginTop: "12px", color: "#4a525d", lineHeight: 1.55 }}>
            Overgive ran into an unexpected error. Try reloading this page. Your
            local CSV files stay in your browser and are never uploaded.
          </p>
          <div style={{ marginTop: "20px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                minHeight: "44px",
                minWidth: "44px",
                padding: "10px 18px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: "#0f5c5c",
                color: "#ffffff",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <Link
              href="/"
              style={{
                minHeight: "44px",
                minWidth: "44px",
                padding: "10px 18px",
                borderRadius: "6px",
                border: "1px solid #b9c1ca",
                backgroundColor: "#ffffff",
                color: "#14171a",
                fontWeight: 500,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              Go to Start
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}

"use client";

import Link from "next/link";

const FALLBACK_CSS = `
:root {
  --ge-bg: #fafafa;
  --ge-panel: #ffffff;
  --ge-ink: #0a0a0a;
  --ge-muted: #52525b;
  --ge-border: #e4e4e7;
  --ge-border-strong: #c8c8ce;
  --ge-accent: #0f5c5c;
  --ge-accent-ink: #ffffff;
  --ge-loss: #b91c1c;
}
@media (prefers-color-scheme: dark) {
  :root {
    --ge-bg: #0a0a0a;
    --ge-panel: #121214;
    --ge-ink: #f5f5f7;
    --ge-muted: #a1a1aa;
    --ge-border: #26262b;
    --ge-border-strong: #3a3a42;
    --ge-accent: #38a8a8;
    --ge-accent-ink: #07191a;
    --ge-loss: #f87171;
  }
}
.ge-body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  line-height: 1.6;
  background-color: var(--ge-bg);
  color: var(--ge-ink);
}
.ge-card {
  max-width: 560px;
  width: 100%;
  background-color: var(--ge-panel);
  border: 1px solid var(--ge-border);
  border-left: 3px solid var(--ge-loss);
  border-radius: 10px;
  padding: 28px;
}
.ge-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 44px;
  padding: 10px 18px;
  border-radius: 6px;
  font-weight: 500;
  font-size: 15px;
  text-decoration: none;
  cursor: pointer;
}
.ge-btn:focus-visible {
  outline: 2px solid var(--ge-accent);
  outline-offset: 2px;
}
.ge-btn-primary {
  border: none;
  background-color: var(--ge-accent);
  color: var(--ge-accent-ink);
}
.ge-btn-secondary {
  border: 1px solid var(--ge-border-strong);
  background-color: var(--ge-panel);
  color: var(--ge-ink);
}
`;

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <head>
        <style>{FALLBACK_CSS}</style>
      </head>
      <body className="ge-body">
        <main role="alert" className="ge-card">
          <h1 style={{ margin: 0, fontSize: "24px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            Something went wrong
          </h1>
          <p style={{ marginTop: "12px", color: "var(--ge-muted)", maxWidth: "65ch" }}>
            Overgive ran into an unexpected error. Try reloading this page. Your
            local CSV files stay in your browser and are never uploaded.
          </p>
          <div style={{ marginTop: "20px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => reset()}
              className="ge-btn ge-btn-primary"
            >
              Try again
            </button>
            <Link href="/" className="ge-btn ge-btn-secondary">
              Go to Start
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}

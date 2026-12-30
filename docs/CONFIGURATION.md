# Configuration and verification

Overgive runs sample tests and browser-only CSV reports without environment variables. Copy `.env.example` to `.env.local` only when you want live Claude API rule extraction, live agent replay, Upstash Redis rate limiting or Sentry error tracking. Never commit `.env` or `.env.local`.

## Environment variables

- `ANTHROPIC_API_KEY`: Server-only Claude API key. Never prefix this variable with `NEXT_PUBLIC_`.
- `ANTHROPIC_SPENDING_LIMIT_CONFIRMED`: Set to `true` only after you set a spending limit in the Anthropic console.
- `ANTHROPIC_MODEL`: Claude model identifier used by server routes and benchmark scripts. Default value in `.env.example` is `claude-sonnet-4-20250514`.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`: Upstash Redis credentials for shared rate-limit counters. Counters hold no merchant data and no rule text.
- `RATE_LIMIT_PER_IP_PER_MINUTE`: Maximum weighted step-turns per minute per IP address. Default value is `40`.
- `RATE_LIMIT_DAILY_TOTAL`: Maximum total AI route requests per day across all users. Default value is `200`.
- `RATE_LIMIT_DAILY_TOKENS`: Maximum total AI tokens per day across all users. Default value is `500000`.
- `TRUSTED_PROXY_IP_HEADER`: Optional proxy header name used only when you host Overgive off Vercel behind a proxy that overwrites the header. On Vercel (`VERCEL=1`), Overgive reads `x-real-ip`.
- `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN`: Optional Sentry DSN values. Outgoing error events include only error type, stack file and line, release and environment. Session replay and breadcrumbs stay disabled.
- `NEXT_PUBLIC_SITE_URL`: Public base URL for `sitemap.xml`, `robots.txt`, social metadata and production API origin checks. In production (`NODE_ENV=production`), AI POST routes return HTTP `403` when the `Origin` header does not match `NEXT_PUBLIC_SITE_URL` or when `Sec-Fetch-Site` is not `same-origin`.
- `OVERGIVE_FAKE_AI`: Set to `1` only for automated browser tests with fake AI responses. Production deployments reject this flag whenever `VERCEL` is set.

## Server route protections

Production AI routes (`/api/extract-rules` and `/api/replay-agents`) apply these safeguards on every request:

- Reject requests whose `Content-Type` does not start with `application/json` with HTTP `415`.
- Enforce same-origin `Origin` and `Sec-Fetch-Site` headers in production with HTTP `403`.
- Set `Cache-Control: no-store` on `/api/extract-rules`, `/api/replay-agents` and `/api/health`.
- Reject payloads above 64 KB or instruction text above 10,000 characters with HTTP `413`.
- Cap `confirmedRules` at 30 and live replay `steps` at 6.
- Weight replay rate limits by step count and enforce the daily token limit with HTTP `429`.
- Fail closed with HTTP `503` in production if Claude configuration or Upstash Redis is missing or unreachable.

## Verification commands

Run typecheck, lint, unit tests, property tests and the production build:

```bash
npm run check
```

Run a production dependency security audit:

```bash
npm audit --omit=dev --audit-level=high
```

Install Playwright Chromium once and run browser end-to-end tests:

```bash
npx playwright install chromium
npm run test:e2e
```

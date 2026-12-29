# Release Checklist (Task 5.10)

Status: **WAITING FOR USER** — never deploy without explicit user approval.

## 1. Prerequisites before deploying to Vercel
1. Connect your GitHub repository to a Vercel project under your account.
2. Configure production environment variables in Vercel (never commit secrets):
   - `NEXT_PUBLIC_SITE_URL=https://<your-domain>`
   - `ANTHROPIC_API_KEY=<server-key>`
   - `ANTHROPIC_MODEL=claude-sonnet-4-20250514`
   - `ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true` (only after setting a hard monthly spending limit in Anthropic console)
   - `UPSTASH_REDIS_REST_URL=<upstash-url>`
   - `UPSTASH_REDIS_REST_TOKEN=<upstash-token>`
   - Optional: `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (session replay stays off; merchant/rule scrubbing is enabled)
3. Ensure `CROSSFIRE_FAKE_AI` is NOT set in production.

## 2. Final local verification before pushing or deploying
```bash
npm ci
npm run check
npm run test:e2e
```

## 3. Post-deploy verification (private window and phone)
1. Check `GET https://<your-domain>/api/health` returns `200` and `{"ok":true,"service":"crossfire"}`.
2. Open `https://<your-domain>/` in a private browser window on desktop and on a phone:
   - Click **Test sample agents** -> confirm loss path, shared budget (₹150.00) and recorded example run load in 1 click.
   - Click **Check past orders** -> **Load sample data** -> confirm `₹150.01 lost across 3 orders because giveaways combined.` loads in 2 clicks with zero network requests containing order data.
   - Open `/privacy`, `/terms`, `/robots.txt`, `/sitemap.xml`, and a bad URL (confirm custom 404).
   - Inspect response headers for `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`.
3. Configure external uptime monitoring against `GET https://<your-domain>/api/health`.

## 4. Rollback
See `docs/ROLLBACK.md` for immediate AI kill-switch, Vercel Instant Rollback and Git revert steps.

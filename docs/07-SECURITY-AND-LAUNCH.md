# Security and launch

## Browser and order files (all stages)
- No analytics, session replay, remote fonts or third-party scripts. The one
  exception is Sentry from Stage 5, without merchant data.
- Keep merchant data in memory only. Do not use localStorage or IndexedDB.
- Show CSV text as text, never as HTML.
- If you export CSV, put `'` before a text cell that starts with `=`, `+`, `-`,
  `@`, tab or carriage return. Spreadsheets can run such cells as formulas.
- If a column name looks like name, email, phone or address, warn the user to
  remove it. Do not show its values.
- Check file size before parsing. Do not trust the file extension.

## Server routes (from Stage 3)
- Agent rule text, invented replay events and fake shop results can go to the
  server and the Claude API. Order files and real customer data never can.
- Keep the AI key on the server. Commit `.env.example`, never `.env`.
- Validate the request and response with Zod.
- Limit input to 10,000 characters. Set a timeout and a maximum output size.
- Add a limit per IP address and a daily limit for all users. In-memory
  counters are not reliable on serverless hosts, so use a shared store.
- Set a spending limit with the AI provider.
- Do not log rule text, replay events or fake shop results. Log only
  request ID, status, duration and token count.
- Tell the user before sending that rule text, invented replay events and fake
  shop results go to the Claude API.
- Treat rule text as data. The extraction call has no tools.
- Agent replay uses a fake shop in memory. It has no real payment keys.
- Return a clear error and correct HTTP status. Hide internal details.

There is no login, so do not build one. If accounts become necessary, stop and
ask. Use a tested auth library, not custom code.

## Launch checklist
- [x] HTTPS, Content Security Policy, frame protection and secure headers (`next.config.ts`)
- [x] No secret in the browser bundle or git history (verified against `.next/static/` and `git log`)
- [x] Dependency audit reviewed (`npm audit`: 0 vulnerabilities)
- [x] Privacy policy and terms match the real data flow (`/privacy`, `/terms`)
- [x] No cookie banner if there are no non-essential cookies (zero non-essential cookies used)
- [x] Title, description, social image, favicon, sitemap and robots.txt (`layout.tsx`, `opengraph-image.tsx`, `icon.svg`, `sitemap.ts`, `robots.ts`)
- [x] Custom 404 and no broken links (`not-found.tsx`)
- [x] Accessibility, contrast and mobile checks (verified across 360/768/1440 px, keyboard & reduced motion)
- [x] Bundle checked; heavy code loaded only when needed (Workers + lazy client Sentry import)
- [ ] Error and uptime monitoring without merchant data (Sentry scrubber + `/api/health` built; live Sentry DSN & uptime account WAITING FOR USER)
- [x] CI runs all checks (`.github/workflows/ci.yml`)
- [x] Rollback steps tested (`docs/ROLLBACK.md`; live Vercel rollback waits for Vercel deploy)
- [x] README has setup, limits and an example (`README.md`)

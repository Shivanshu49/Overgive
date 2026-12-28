# Architecture

## Stack
Next.js (App Router), React, TypeScript strict mode, Tailwind CSS, Papa Parse,
Zod, Vitest, fast-check, Playwright.

Use current stable versions that support each other. Check peer dependencies.
If two versions conflict, use the newest version that both support. Do not use
`--force` or `--legacy-peer-deps`. Commit the lock file.

## Browser and server
Stages 1 and 2 have no server route and no AI. Next.js server routes start in
Stage 3.

- Order files stay in the browser in all stages.
- Agent rule text, invented replay events and fake shop results can go to the
  server and the Claude API.
- Order files and real customer data never can.
- There is no database and no login in any stage.

## Services
Do not install or connect a service before its stage.

| Service | Use | Starts |
|---|---|---|
| Claude API | Read rules and run agent replay, from the server only | Stage 3 |
| Upstash Redis | Rate limit counters for the server routes | Stage 3 |
| Vercel | Hosting | Stage 5, after the user approves the deployment |
| GitHub Actions | CI: `npm run check` and `npm run test:e2e` | Stage 5 at the latest |
| Sentry | Error reports without merchant data | Stage 5 |

Upstash Redis is not an app database. It holds only counters that expire. It
never holds merchant data or rule text.

Sentry must not receive file contents, row values, rule text or request bodies.
Keep session replay off.

## Folders
```text
src/
  engine/           pure functions, no imports from other src folders
    money.ts        parse and format minor units
    types.ts        shared types
    classify.ts     order classification
    report.ts       leak report totals and groups
    limits.ts       Later: limit replay, not in the current plan
    search.ts       loss path search
    shared-limit.ts shared limit for the loss path
  import/           CSV parsing and row validation
  workers/          runs import and engine work off the main thread
  features/         UI, grouped by feature
  app/              routes and layout
  ai/               server code, from Stage 3
tests/              unit, property and browser tests
  helpers/          CSV reader for fixtures, used only by tests
fixtures/           fixed inputs and expected results
```

## Data flow
Agent test:
```text
rule text -> server route -> Claude API -> rules with quotes -> user confirms
          -> loss path search in the browser -> result -> UI
```

Leak report, in the browser only:
```text
CSV -> validate rows -> typed orders -> engine -> report -> UI
                     \-> row problems ------------------/
```

## Boundaries
- `engine` receives typed data and returns plain data.
- `import` converts text to typed data and reports problems.
- UI formats results. UI does not calculate profit.
- A lint rule must block imports from `engine` to `app`, `features`, `import`,
  `workers` or `ai`.
- Only tests can import from `tests/helpers/`.

## Scripts
`npm run check` runs type check, lint, unit tests and production build.
`npm run test:e2e` runs the browser tests.

## Limits
Each file: 5 MB and 50,000 rows. Show a clear message above a limit. Run file
parsing and rule search in a Web Worker so that the page stays usable.

# Architecture

## Stack
Next.js (App Router), React, TypeScript strict mode, Tailwind CSS, Papa Parse,
Zod, Vitest, fast-check, Playwright.

Use current stable versions that support each other. Check peer dependencies.
If two versions conflict, use the newest version that both support. Do not use
`--force` or `--legacy-peer-deps`. Commit the lock file.

## Stages 1 to 3 run in the browser
There is no server route, database, login, analytics or AI. The merchant's
file does not leave the browser.

## Services
Do not install or connect a service before its stage.

| Service | Use | Starts |
|---|---|---|
| Claude API | Read rules and run agent replay, from the server only | Stage 4 |
| Upstash Redis | Rate limit counters for the Stage 4 server route | Stage 4 |
| Vercel | Hosting | Stage 5, after the user approves the deployment |
| GitHub Actions | CI: `npm run check` and `npm run test:e2e` | Stage 5 at the latest |
| Sentry | Error reports without merchant data | Stage 5 |

There is no database and no login in Stages 1 to 5. Upstash Redis holds only
counters that expire. It never holds merchant data or rule text.

Sentry must not receive file contents, row values, rule text or request bodies.
Keep session replay off.

## Folders
```text
src/
  engine/           pure functions, no imports from other src folders
    money.ts        parse and format minor units
    types.ts        shared types
    classify.ts     Stage 1 order classification
    report.ts       Stage 1 totals and groups
    limits.ts       Stage 2 limit replay
    search.ts       Stage 3 rule search
  import/           CSV parsing and row validation
  workers/          runs import and engine work off the main thread
  features/         UI, grouped by feature
  app/              routes and layout
  ai/               Stage 4 only, server code
tests/              unit, property and browser tests
fixtures/           fixed inputs and expected results
```

## Data flow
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

## Scripts
`npm run check` runs type check, lint, unit tests and production build.
`npm run test:e2e` runs the browser tests.

## Limits
Each file: 5 MB and 50,000 rows. Show a clear message above a limit. Run file
parsing and rule search in a Web Worker so that the page stays usable.

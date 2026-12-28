# Stage 1: core engine (approximately 5 hours)

**Result:** tested engine functions that calculate profit, classify each order
and find the smallest cause. No product screens, AI, server, database or login.

- [x] **1.1 Project setup.** The app generator can refuse a folder that has
  files. If so, generate the app in a temporary folder and copy it here. Do not
  overwrite `AGENTS.md`, `CLAUDE.md`, `PROGRESS.md`, `docs`, `stages` or
  `fixtures`.
  Add strict TypeScript, tests, lint boundary and `npm run check`.
  *Check:* `npm run check` passes with one simple test.
- [x] **1.2 Money.** Build parse and format functions in `engine/money.ts`.
  *Check:* all money tests in `docs/06-TESTING.md` pass.
- [x] **1.3 Classification.** Build types, profit, status, leak amount and
  smallest cause. Add a small CSV reader in `tests/helpers/` for the valid
  fixtures. Only tests can use it. Task 4.1 builds the real importer.
  *Check:* every order matches `fixtures/stage1/expected.json` for both floors.
- [x] **1.4 Report.** Build totals, counts and source groups.
  *Check:* the summary matches both floors in the same file.
- [x] **1.5 Property tests.** Add the Stage 1 property tests.
  *Check:* they pass with at least 500 runs each.

## Gate
Run all tests, review the full Stage 1 diff against the documents, fix any
problems, write a short Stage 1 report (test output and known limits) in
`PROGRESS.md`, and continue to Stage 2.

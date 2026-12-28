# Stage 1: leak report (approximately 10 hours)

**Result:** a user loads two files and sees where giveaways combined into a
loss. No AI, server, database or login.

- [ ] **1.1 Project setup.** The app generator can refuse a folder that has
  files. If so, generate the app in a temporary folder and copy it here. Do not
  overwrite `AGENTS.md`, `CLAUDE.md`, `PROGRESS.md`, `docs`, `stages` or
  `fixtures`.
  Add strict TypeScript, tests, lint boundary and `npm run check`.
  *Check:* `npm run check` passes with one simple test.
- [ ] **1.2 Money.** Build parse and format functions in `engine/money.ts`.
  *Check:* all money tests in `docs/06-TESTING.md` pass.
- [ ] **1.3 Classification.** Build types, profit, status, leak amount and
  smallest cause.
  *Check:* every order matches `fixtures/stage1/expected.json` for both floors.
- [ ] **1.4 Report.** Build totals, counts and source groups.
  *Check:* the summary matches both floors in the same file.
- [ ] **1.5 Property tests.** Add the Stage 1 property tests.
  *Check:* they pass with at least 500 runs each.
- [ ] **1.6 Import.** Parse and validate both files. Report row problems.
  *Check:* good files have no problems. Bad files match
  `fixtures/stage1-bad/expected.json`.
- [ ] **1.7 Worker and upload.** Add file areas, limits, templates, progress
  and the check screen.
  *Check:* the page responds while a 50,000-row file loads.
- [ ] **1.8 Report screen.** Add sample data, floor input, main number, groups,
  order list and order detail.
  *Check:* the sample shows 150.01 combined loss across 3 orders.
- [ ] **1.9 Browser and quality checks.** Add the browser tests. Check
  keyboard use, three screen sizes, reduced motion and all states.
  *Check:* `npm run check` and `npm run test:e2e` pass.

## Gate
Show the user the sample report, test output and known limits. Stop. The user
now shows the report to shop owners.

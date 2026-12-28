# Stage 4: leak report (approximately 6 hours)

**Start condition:** Stage 3 gate passed. Under D-31, the owner check stays
marked "not done" and does not block Stage 4.
**Result:** a user loads two files and sees where giveaways combined into a
loss. The files stay in the browser.

- [ ] **4.1 Import.** Parse and validate both files. Report row problems.
  *Check:* good files have no problems. Bad files match
  `fixtures/stage1-bad/expected.json`.
- [ ] **4.2 Worker and upload.** Add the "Check past orders" action on the
  Start screen, file areas, limits, templates, progress and the check screen.
  *Check:* the page responds while a 50,000-row file loads.
- [ ] **4.3 Report screen.** Add sample data, floor input, main number, groups,
  order list and order detail.
  *Check:* the sample shows 150.01 combined loss across 3 orders.
- [ ] **4.4 Link both parts.** From a leak group in the report, let the user
  open the rule form with the source names filled in. Do not guess amounts or
  events.
- [ ] **4.5 Browser and quality checks.** Add the Stage 4 browser tests in
  `docs/06-TESTING.md`. Check keyboard use, three screen sizes, reduced motion
  and all states.
  *Check:* `npm run check` and `npm run test:e2e` pass.

## Gate
Run all tests (`npm run check` and `npm run test:e2e`), verify the sample
report, keyboard navigation, three screen sizes, reduced motion and zero server
leakage of order files. Review the full Stage 4 diff against the documents, fix
any problems, write a short Stage 4 report in `PROGRESS.md`, and continue to
Stage 5.

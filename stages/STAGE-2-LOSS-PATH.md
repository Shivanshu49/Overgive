# Stage 2: loss path (approximately 12 hours)

**Start condition:** Stage 1 gate passed.
**Result:** the user enters rules in a form and sees how they can combine into
a loss before launch.

- [x] **2.1 Rule types.** Add Zod schemas for rules and test products.
- [x] **2.2 Search.** Build the search in `docs/04-ENGINE-RULES.md`.
  *Check:* all cases in `fixtures/stage3/cases.json` pass.
- [x] **2.3 Independent check.** Add the brute-force property test.
  *Check:* both methods agree in at least 500 generated cases.
- [x] **2.4 Worker.** Run the search in a worker with progress and cancel.
- [x] **2.5 Rule form.** Add, edit and delete rules. Select possible events.
  Start with a working example.
- [x] **2.6 Result.** Show the shortest and largest leak as a sequence of steps
  with the profit after each step.
- [x] **2.7 Shared limit.** Build the shared limit rules in
  `docs/04-ENGINE-RULES.md`. Put the code in `src/engine/shared-limit.ts`.
  Suggest the budget, search again and show its effect on the normal examples.
  *Check:* price 1000, cost 750, floor 0, promo 100, late refund 100 and credit
  100, each used once. Reserve is 100, budget is 150, lowest profit is 0, and
  there is no leak in any order of steps.
- [ ] **2.8 Start screen and sample agents.** "Test sample agents" loads promo,
  delivery and support rules and shows the loss path.
  *Check:* the loss path opens in one click.
- [ ] **2.9 Browser tests.** Set up Playwright. Test the sample, rule form,
  result and shared limit.
  *Check:* `npm run check` and `npm run test:e2e` pass.

## Gate
Run all tests (`npm run check` and `npm run test:e2e`), verify a leak, a
no-leak result (with step limit), a stopped search, sample agents and shared
limit. Review the full Stage 2 diff against the documents, fix any problems,
write a short Stage 2 report in `PROGRESS.md`, and continue to Stage 3.

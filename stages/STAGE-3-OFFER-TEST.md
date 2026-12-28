# Stage 3: offer test (approximately 10 hours)

**Start condition:** Stage 2 is approved, and at least 2 of 3 shop owners would
change a rule. If not, stop and discuss the direction.
**Result:** the user enters rules in a form and sees how they can combine into
a loss before launch.

- [ ] **3.1 Rule types.** Add Zod schemas for rules and test products.
- [ ] **3.2 Search.** Build the search in `docs/04-ENGINE-RULES.md`.
  *Check:* all cases in `fixtures/stage3/cases.json` pass.
- [ ] **3.3 Independent check.** Add the brute-force property test.
  *Check:* both methods agree in at least 500 generated cases.
- [ ] **3.4 Worker.** Run the search in a worker with progress and cancel.
- [ ] **3.5 Rule form.** Add, edit and delete rules. Select possible events.
  Start with a working example.
- [ ] **3.6 Result.** Show the shortest and largest leak as a sequence of steps
  with the profit after each step.
- [ ] **3.7 Shared limit.** Suggest the limit, search again and show its effect
  on the merchant's normal examples.
- [ ] **3.8 Link both parts.** From a Stage 1 leak group, let the user open the
  rule form with the source names filled in. Do not guess amounts or events.

## Gate
Show a leak, a no-leak result and a stopped search. The no-leak text must
include the step limit. Stop.

# Stage 2: loss path (approximately 10 hours)

**Start condition:** the user approved Stage 1.
**Result:** the user enters rules in a form and sees how they can combine into
a loss before launch.

- [ ] **2.1 Rule types.** Add Zod schemas for rules and test products.
- [ ] **2.2 Search.** Build the search in `docs/04-ENGINE-RULES.md`.
  *Check:* all cases in `fixtures/stage3/cases.json` pass.
- [ ] **2.3 Independent check.** Add the brute-force property test.
  *Check:* both methods agree in at least 500 generated cases.
- [ ] **2.4 Worker.** Run the search in a worker with progress and cancel.
- [ ] **2.5 Rule form.** Add, edit and delete rules. Select possible events.
  Start with a working example.
- [ ] **2.6 Result.** Show the shortest and largest leak as a sequence of steps
  with the profit after each step.
- [ ] **2.7 Shared limit.** Suggest the limit, search again and show its effect
  on the merchant's normal examples.

## Gate
Show a leak, a no-leak result and a stopped search. The no-leak text must
include the step limit. Stop.

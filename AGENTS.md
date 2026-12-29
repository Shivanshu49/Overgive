# Agent instructions: Overgive

Overgive tests AI agents before launch. Find where your AI agents give away too much, together. It finds how agents that each obey their own rules can lose money together. A smaller second part shows online shops where past discounts, refunds and credits lost money together.

## Read in this order
1. `PROGRESS.md`: current stage and next task
2. `docs/01-PRODUCT.md`: purpose and scope
3. `docs/02-ARCHITECTURE.md`: folders and boundaries
4. `docs/03-DATA-FORMAT.md` and `docs/04-ENGINE-RULES.md`: exact behavior
5. The current file in `stages/`

Read `docs/05-UI-UX.md` before UI work. Read `docs/06-TESTING.md` before you
write tests. Read `docs/07-SECURITY-AND-LAUNCH.md` before you add a server
route, a dependency or a deployment.

## Work loop
1. Work on branch `build/full` across Stages 1 to 5 in order. Do not build
   `stages/LATER-LIMIT-REPLAY.md`.
2. For each task: write failing tests first for engine code, write the smallest
   code that passes, run the task check and `npm run check`, update
   `PROGRESS.md`, create one local commit on `build/full`, and continue.
3. At each stage end: run all tests, review the full stage diff against the
   documents, fix problems, write a short stage report in `PROGRESS.md`, and
   continue without waiting.
4. If stuck on a task: find the root cause. After 3 different failed fixes,
   mark the task `BLOCKED` with the exact error and continue only with tasks
   that do not depend on it.
5. For work that requires user accounts, keys, external sets, interviews,
   deployment or video recording: build everything around it without faking
   results, mark it `WAITING FOR USER`, and continue.
6. Stop early only if all remaining work is blocked, or if the next step can
   delete data, expose a secret or cost unapproved money.

## Hard rules
- Commit locally on `build/full` (one commit per finished task). Never push,
  merge, deploy, publish or change `main` or `master`.
- Do not wait between tasks or stages during the `build/full` run.
- The owner check does not block Stage 4. Keep it marked "not done" until the
  user completes the interviews.
- Do not build `stages/LATER-LIMIT-REPLAY.md`. It is not in the current plan.
- Do not add features outside Stages 1 to 5.
- Do not edit a fixture or weaken or skip a test to make it pass. If a fixture
  looks wrong, show the calculation and ask.
- Money is an integer in minor units (paise, cents). Never use a decimal
  number for money after parsing.
- Engine code is pure. It has no UI, network, clock, random or AI calls.
- AI never decides if a leak exists. The engine decides.
- Never drop a bad input row silently.
- Never log, store or send the contents of a merchant's file.
- Never say "safe" or "no leaks possible". Report the limit of the check.
- Never write that Overgive is the first or only tool of its kind.
- Never state a benchmark result, live replay result or owner feedback that was
  not measured in this repo. Label the sample run "Example run" until a real
  run is recorded.

## If the documents conflict
Use this order: fixtures, `04-ENGINE-RULES.md`, `03-DATA-FORMAT.md`, stage
file, other documents. Tell the user about the conflict.

## If something is not specified
Choose the simplest cautious option, add it to `docs/08-DECISIONS.md` and list
it in the final report. Stop and ask only if the choice can delete data, expose
a secret or cost unapproved money.

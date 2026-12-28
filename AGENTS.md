# Agent instructions: Crossfire

Crossfire tests AI agents before launch. It finds how agents that each obey
their own rules can lose money together. A smaller second part shows online
shops where past discounts, refunds and credits lost money together.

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
1. Do one unchecked task only.
2. For engine code, write the failing test first.
3. Write the smallest code that passes.
4. Run `npm run check`.
5. Mark the task in `PROGRESS.md` and add one line to its log.
6. Show the diff and the check results. Then stop.

## Hard rules
- Do not commit, push, merge or deploy without the user's explicit approval.
- Do not start the next stage until the user approves the current gate.
- Do not start Stage 4 until the user has talked to 3 shop owners. If fewer
  than 2 say the problem is real, stop and ask the user. This does not block
  Stages 1 to 3.
- Do not build `stages/LATER-LIMIT-REPLAY.md`. It is not in the current plan.
- Do not add features that the current stage does not name.
- Do not edit a fixture or weaken a test to make it pass. If a fixture looks
  wrong, show the calculation and ask.
- Money is an integer in minor units (paise, cents). Never use a decimal
  number for money after parsing.
- Engine code is pure. It has no UI, network, clock, random or AI calls.
- AI never decides if a leak exists. The engine decides.
- Never drop a bad input row silently.
- Never log, store or send the contents of a merchant's file.
- Never say "safe" or "no leaks possible". Report the limit of the check.
- Never write that Crossfire is the first or only tool of its kind.
- Never state a benchmark result that was not measured in this repo.

## If the documents conflict
Use this order: fixtures, `04-ENGINE-RULES.md`, `03-DATA-FORMAT.md`, stage
file, other documents. Tell the user about the conflict.

## If something is not specified
Choose the simplest option and add it to `docs/08-DECISIONS.md`. Ask first if
the choice changes money results, privacy, cost or scope.

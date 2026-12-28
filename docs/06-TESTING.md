# Testing

## Fixtures
- `fixtures/stage1/`: 10 orders with known answers
- `fixtures/stage1-bad/`: rows that must be rejected
- `fixtures/stage3/cases.json`: rule search cases

The folders keep their old names. The numbers are not the current stages:
stage1 = engine and leak report, stage1-bad = import, stage3 = loss path.

The expected files are the contract. Amounts in them are in minor units.

## Required unit tests
- Money: `0`, `0.01`, `99.99`, `1000.5`, commas, symbols, 3 decimals, negative
  values and very large values
- Each classification rule and the order of the rules
- Profit exactly at the floor, 1 unit above and 1 unit below
- Smallest cause, equal amounts, and unused extra giveaways
- Each row problem code
- Limit replay (Later): refunds stay in full, date order and percent rounding
- Loss path: shortest, largest, blockedBy direction, maxUses, step limit,
  state limit and each status
- Shared limit: the example in task 2.7

## Required property tests (fast-check)
- Changing the input order does not change the report.
- `profit + sum(giveaways) = price - cost`.
- One more giveaway never increases profit.
- The smallest cause goes below the floor. Without its smallest item, it does
  not.
- For up to 8 giveaways, compare the smallest-cause size with a full search of
  all subsets.
- For up to 4 rules and 4 steps, compare the loss path search with a separate
  brute-force search. Do not reuse code from `search.ts`.

## Browser tests
Agent path, Stage 2 (task 2.9):
1. Sample agents: one click from Start to the loss path
2. Rule form: add, edit and delete a rule, and select events
3. Result: each step shows the profit after it
4. Shared limit: the budget and each reduced giveaway

Agent path, Stage 3 (task 3.12), with a fake AI response:

5. Instructions: pasted text gives rules with quotes
6. Confirmation: the search cannot run with an unconfirmed rule
7. Replay: "leak occurred in X of 10 runs", including 0

Leak report, Stage 4 (task 4.5):

8. Sample data to report to order detail
9. Upload of `fixtures/stage1/`, with the same expected totals
10. Upload of bad files, with all problems visible

Both paths, Stage 4 (task 4.5):

11. Keyboard-only main path
12. No network request contains order file contents, in any stage

## Done means
All checks pass, no test is skipped, and the user has seen the result. A test
that passes only after a retry is a failure to investigate.

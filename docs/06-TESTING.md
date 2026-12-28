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
- Loss path: shortest, largest, blockedBy direction, maxUses, step limit and
  state limit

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
1. Sample data to report to order detail
2. Upload of `fixtures/stage1/`, with the same expected totals
3. Upload of bad files, with all problems visible
4. Keyboard-only main path
5. No network request contains order file contents, in any stage

## Done means
All checks pass, no test is skipped, and the user has seen the result. A test
that passes only after a retry is a failure to investigate.

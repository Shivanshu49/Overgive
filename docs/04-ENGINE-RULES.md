# Engine rules

All amounts are integers in minor units. `floor` is the lowest acceptable
profit for one order. The merchant sets it. The default is 0.

## Calculation
```text
base   = price - cost
profit = base - sum(all giveaways)
```

## Classification
Use the first rule that matches.

| Order | Condition | Status |
|---|---|---|
| 1 | order has incomplete giveaway data | NEEDS_REVIEW: INCOMPLETE_DATA |
| 2 | item_returned is true | NEEDS_REVIEW: ITEM_RETURNED |
| 3 | sum(giveaways) > price | NEEDS_REVIEW: GIVEAWAYS_EXCEED_PRICE |
| 4 | base < floor | BASE_LOSS |
| 5 | profit >= floor | OK |
| 6 | one giveaway alone makes base - amount < floor | SINGLE_LEAK |
| 7 | all other orders | COMBINED_LEAK |

A result exactly equal to the floor is OK.

A returned item can go back into stock, so its real cost is not known. That is
why the engine sends it to review.

## Leak amount
```text
leakAmount = floor - profit
```
Calculate this for BASE_LOSS, SINGLE_LEAK and COMBINED_LEAK only. In the UI, say
"loss" only if profit < 0. Otherwise say "below your limit".

## Smallest cause
For a COMBINED_LEAK:
1. Sort giveaways by amount, high to low. For equal amounts, sort by
   giveaway_id, A to Z.
2. Add giveaways in that order until `base - sum < floor`.
3. The added giveaways are the smallest cause.

This is correct because the largest N amounts always give the largest possible
sum of N giveaways. A different set of the same size can also cause the leak.
In the UI, call this "one smallest combination".

## Report
- Count and total leakAmount for each leak status. Keep the totals separate.
- The main number is the COMBINED_LEAK total.
- Count OK and each NEEDS_REVIEW reason.
- Group combined leaks by the unique source names in the smallest cause,
  sorted A to Z. Sort groups by leak total, then count, both high to low, then
  by name.

## Limit replay (Later)
Later: this is not in the current plan. See `stages/LATER-LIMIT-REPLAY.md`.

A limit is a maximum total giveaway for one order, as a whole percent of price:
`allowed = floor(price * percent / 100)`.

1. Include only orders with status OK, SINGLE_LEAK or COMBINED_LEAK.
2. Sort giveaways by occurred_at, then giveaway_id.
3. The merchant marks each source as "can be limited" or "must be paid".
   Discounts and credits start as "can be limited". Refunds start as "must be
   paid", because a customer can have a legal right to a refund.
4. Always give a "must be paid" amount in full. It also uses the limit.
5. For other giveaways, give `min(amount, max(0, allowed - alreadyGiven))`.

For each percent from 5 to 50 in steps of 5, report:
- prevented: the decrease in total COMBINED_LEAK amount
- healthyAffected: OK orders where a giveaway became smaller
- healthyWithheld: the total amount removed from those orders

Measure prevented on the orders that were COMBINED_LEAK before the replay.
After the replay, their leak amount is `max(0, floor - newProfit)`.

Recommendation:
1. Sort orders by date. Use the first 70% to choose and the last 30% to test.
2. Keep limits that prevent at least 80% of the combined leak in the first
   part.
3. Choose the lowest healthyAffected, then the lowest healthyWithheld, then
   the highest percent.
4. Show the results from the last 30%, not from the first part.
5. If no limit qualifies, or if either part has fewer than 5 combined leaks,
   show "Not enough evidence to recommend a limit".

Say "would have prevented in this replay". Do not promise future savings.

## Loss path search
A rule has:
```text
id, source, type
amount: { kind: "fixed", minor } or
        { kind: "percent", percent, maxMinor? }
event                 for example DELIVERED_LATE
maxUses               1 to 10 for one order
minPrice?             the rule needs at least this price
blockedBy[]           rule IDs that block this rule if already used
mustBePaid?           true: pay in full; false: the shared limit can reduce it
upTo?                 true: any amount from 1 minor unit up to the maximum
```
A percent amount uses the list price and rounds down to a minor unit.

For an `upTo` rule, the loss-path search and shared-limit calculation use the
maximum amount (`resolveRuleAmount`). In fake-shop agent replay, any integer
minor amount from `1` to that maximum obeys the rule; any amount above the
maximum (or 0 or less) is still `RULE_BROKEN`.

### Event timing
An optional `eventPhases` map assigns each event to `"at_checkout"` or
`"after_checkout"`. Default UI phases are `ORDER_PLACED` (`"at_checkout"`),
`DELIVERED_LATE` (`"after_checkout"`) and `COMPLAINT` (`"after_checkout"`).
Users can choose either phase for custom events.

Once any `"after_checkout"` rule is used, no `"at_checkout"` rule can follow.
`eventPhases` is optional in the engine so existing fixtures without phases
continue to run unchanged.

One step is one giveaway. Before the search, the merchant selects which events
can occur. A rule can be used when its event is selected, the price is high
enough, uses < maxUses, no rule in blockedBy was used before it, and event
timing allows its phase.

The state is the number of uses of each rule. Use breadth-first search:
1. Start with no giveaways. Sort rules by ID.
2. Add each permitted rule use as a new state. Skip a state already seen.
3. Stop at `maxSteps`. The default is 6.
4. Stop at 200,000 states and return SEARCH_STOPPED.

Return:
- **shortest:** the first state found with profit < floor
- **largest:** the state with the lowest profit, then the fewest steps, then
  the first found

Status:
- BASE_LOSS: base < floor before any step.
- LEAK_FOUND: a complete search found a state with profit < floor.
- NO_LEAK_WITHIN_LIMIT: a complete search found no leak. Return maxSteps too.
- SEARCH_STOPPED: the search reached the state limit. Return any leak found so
  far in `shortest` and `largest`, or null.

Never return "safe". If the search stopped early, a found leak is still real,
but `largest` is only the largest found so far.

## Shared limit
Overgive suggests one budget for each order. It does not enforce it in a real
shop.

Refunds must be paid in full. Discounts and used credits can be limited. The
user can change this for each rule with `mustBePaid`. If it is absent, it is
true for a refund and false for other types.
```text
reserve = sum of amount * maxUses, for each must-be-paid rule whose event is
          selected and whose minPrice is met
budget  = max(0, base - floor - reserve)
```
1. Ignore blockedBy in the reserve. This is deliberately cautious.
2. The budget is one shared total for all giveaways that can be limited on one
   order. Each one pays `min(amount, budget left)`.
3. If reserve > base - floor, say that a limit on discounts and credits cannot
   prevent every leak. Do not show it as a fix.
4. Run the search again with the budget and show the result.
5. Run the normal examples. By default, these are each rule used once alone.
   The user can add up to 5 sequences. Show each giveaway that the budget
   reduces.

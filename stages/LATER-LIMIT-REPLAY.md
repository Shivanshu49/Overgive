# Later: limit replay (approximately 8 hours)

This is not in the current plan. Do not start it unless the user adds it.

**Start condition:** the user approved Stage 4 and added this work to the plan.
**Result:** the user sees which limit would have helped, and what it would have
cost good customers.

- [ ] **L.1 Limit replay.** Build the replay in `docs/04-ENGINE-RULES.md`.
  *Check:* use order O-01 in `fixtures/stage1/` and a 20% limit. Promo is 100,
  refund is 100, credit becomes 0, and profit becomes 50.
- [ ] **L.2 Compare limits.** Calculate prevented, healthyAffected and
  healthyWithheld for each percent.
  *Check:* a refund marked "must be paid" never changes.
- [ ] **L.3 Recommendation.** Add the 70/30 date split and evidence rule.
  *Check:* `fixtures/stage1/` returns "Not enough evidence".
  Create a larger test set for a successful recommendation.
- [ ] **L.4 Source settings.** Let the user mark each source as "can be
  limited" or "must be paid". Explain the refund default.
- [ ] **L.5 Limit screen.** Show the recommendation, a small comparison table
  and the affected good orders.
  *Check:* text says "in this replay" and makes no promise.

## Gate
Show one successful case and one "not enough evidence" case. Stop.

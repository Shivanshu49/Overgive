# Stage 2: cause and limit (approximately 8 hours)

**Start condition:** the user approved Stage 1.
**Result:** the user sees which limit would have helped, and what it would have
cost good customers.

- [ ] **2.1 Limit replay.** Build the replay in `docs/04-ENGINE-RULES.md`.
  *Check:* use Stage 1 order O-01 and a 20% limit. Promo is 100, refund is 100,
  credit becomes 0, and profit becomes 50.
- [ ] **2.2 Compare limits.** Calculate prevented, healthyAffected and
  healthyWithheld for each percent.
  *Check:* a refund marked "must be paid" never changes.
- [ ] **2.3 Recommendation.** Add the 70/30 date split and evidence rule.
  *Check:* the Stage 1 fixture returns "Not enough evidence".
  Create a larger test set for a successful recommendation.
- [ ] **2.4 Source settings.** Let the user mark each source as "can be
  limited" or "must be paid". Explain the refund default.
- [ ] **2.5 Limit screen.** Show the recommendation, a small comparison table
  and the affected good orders.
  *Check:* text says "in this replay" and makes no promise.

## Gate
Show one successful case and one "not enough evidence" case. Stop. Check the
owner feedback in `PROGRESS.md` before Stage 3.

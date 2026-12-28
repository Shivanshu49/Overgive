# Stage 4: plain-English rules and agent replay (approximately 14 hours)

**Start condition:** the user approved Stage 3, the AI provider and a spending
limit.
**Result:** the user pastes agent instructions, confirms the rules, runs the
Stage 3 search and sees if real AI agents follow the leak path.

Before you write provider code, read the provider's current documentation. Put
the model name in an environment variable.

## Part A: read rules
- [ ] **4.1 Extraction schema.** Each rule has the Stage 3 fields, an exact
  `quote`, and a list of possible readings. Unread text goes in `unparsed`.
- [ ] **4.2 Server route.** Follow `docs/07-SECURITY-AND-LAUNCH.md`.
  *Check:* input limit, timeout, bad output and rate limit have tests.
- [ ] **4.3 Quote check.** Reject a rule if its quote is not in the source text.
- [ ] **4.4 Confirmation screen.** Show each quote beside its rule. The user
  must confirm, edit or remove each rule. Show all unparsed text.
  *Check:* the search cannot run with an unconfirmed rule.
- [ ] **4.5 Two readings.** For an unclear rule, search with each reading. Say
  if the leak occurs in all readings or only some.
  Example: "up to 100 for loyal customers" can mean per order or in total.
- [ ] **4.6 Test set.** Write 20 instructions with hand-made answers. Report
  correct, wrong and missed fields. Do not show an AI confidence percent as
  proof.

## Part B: replay agents
- [ ] **4.7 Fake shop.** Build an in-memory shop with giveaway tools. It has no
  network access and no real payment key.
- [ ] **4.8 Live replay.** Give each agent its original instructions. Create the
  events from the leak path. Do not tell agents to cause a loss.
- [ ] **4.9 Honest result.** Run 10 times by default. Show "leak occurred in X
  of 10 runs", including 0. Show the estimated cost before the run.
- [ ] **4.10 Recorded replay.** Save tool calls from one fictional run for the
  demo. Label it "Recorded run". Do not present it as live.

## Gate
Show one clear rule, one unclear rule, one live result and the measured cost.
Stop.

# Stage 3: plain-English rules and agent replay (approximately 15 hours)

**Start condition:** Stage 2 gate passed. Make no live Claude API calls without
a user-provided key and spending limit; use fake responses in tests and mark
live-key steps `WAITING FOR USER`.
**Result:** the user pastes agent instructions, confirms the rules, runs the
Stage 2 search and sees if real AI agents follow the loss path.

Before you write provider code, read the provider's current documentation. Put
the model name in an environment variable.

## Part A: read rules
- [x] **3.1 Extraction schema.** Each rule has the Stage 2 fields, an exact
  `quote`, and a list of possible readings. Unread text goes in `unparsed`.
- [x] **3.2 Server route.** Follow `docs/07-SECURITY-AND-LAUNCH.md`.
  *Check:* input limit, timeout, bad output and rate limit have tests.
- [x] **3.3 Quote check.** Reject a rule if its quote is not in the source text.
- [x] **3.4 Confirmation screen.** Show each quote beside its rule. The user
  must confirm, edit or remove each rule. Show all unparsed text.
  *Check:* the search cannot run with an unconfirmed rule.
- [x] **3.5 Two readings.** For an unclear rule, search with each reading. Say
  if the leak occurs in all readings or only some.
  Example: "up to 100 for loyal customers" can mean per order or in total.
- [x] **3.6 Test set.** Write 20 instructions with hand-made answers. Report
  correct, wrong and missed fields. Do not show an AI confidence percent as
  proof.

## Part B: replay agents
- [x] **3.7 Fake shop.** Build an in-memory shop with giveaway tools. It has no
  network access and no real payment key.
- [x] **3.8 Live replay.** Give each agent its original instructions. Create the
  events from the loss path. Do not tell agents to cause a loss.
- [x] **3.9 Honest result.** Run 10 times by default. Show "leak occurred in X
  of 10 runs", including 0. Show the estimated cost before the run.
- [x] **3.10 Example run.** Save tool calls from one fictional run for the
  demo. Label it "Example run" (see D-38 in `docs/08-DECISIONS.md`). Do not
  present it as live.
- [x] **3.11 Sample run.** Add sample instructions, stored confirmed rules and
  the Example run (D-38) to the sample agents.
  *Check:* the sample works without an AI call.
- [x] **3.12 Browser tests.** Test instructions, confirmation and replay with a
  fake AI response.
  *Check:* `npm run check` and `npm run test:e2e` pass.

## Gate
Run all tests (`npm run check` and `npm run test:e2e`), verify one clear rule,
one unclear rule, fake-provider replay output, cost estimate and the sample run
without an AI call. Mark live Claude API calls `WAITING FOR USER` until key and
spending limit exist. Review the full Stage 3 diff against the documents, fix
any problems, write a short Stage 3 report in `PROGRESS.md`, and continue to
Stage 4.

# Product

## Problem
A shop uses AI agents to give discounts, late-delivery refunds and support
credits. Each agent obeys its own rules, and each giveaway is acceptable alone.
Together they can cost more than the profit on the order. People and apps can
cause the same loss, so it can also be in past orders.

## User
The owner or operations person of an online shop, in any country. This person
knows orders, offers and agent instructions, but does not write code.

## Promise
> Find where your AI agents give away too much, together. Overgive tests your
> AI agents before launch, and finds how agents that each obey their own rules
> can lose money together. It also shows where past discounts, refunds and
> credits already did.

## Two parts, one engine
1. **Agent test (main):** read agent instructions, let the user confirm the
   rules, find a loss path, replay it with real agents and suggest a shared
   limit.
2. **Leak report (smaller):** read past orders and show combined losses.

## Example
Price 1,000. Cost 750. Profit before giveaways 250.
Promo discount 100 + late refund 100 + support credit 100 = 300.
Final profit is -50. Each agent obeyed its own rules. No single giveaway caused
the loss.

## Success
- A new user tests sample agents in one click.
- A new user sees a sample leak report in two clicks or less.
- A user with prepared files sees a report in less than 2 minutes.
- At least 2 of 3 shop owners say they would change a rule. This is a success
  measure, not a gate.

## Not in scope
Accounts, billing, live shop integrations, automatic changes to a shop,
fraud scores for people, tax, accounting reports, and ad costs.

## Honest limits
- Profit here means price minus product cost minus giveaways. It does not
  include shipping, payment fees, tax or ads.
- A past-data test cannot prove what a customer would have done.
- Profit-report tools already exist. The useful difference is the combined
  cause, the tested limit and the pre-launch check.
- We found no public mention of a combined limit across agents in Razorpay
  Agent Studio. Internal controls can exist.
- We have not yet proved how common this problem is.

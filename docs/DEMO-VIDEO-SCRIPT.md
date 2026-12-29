# 2-Minute Demo Video Script (Task 5.11)

Status: **Script ready — video recording WAITING FOR USER.**
Target length: ~2 minutes (about 280 spoken words at a calm pace).
Note: This script is written in natural spoken English for you to record in your own voice. Update the "Results" beat with your real live benchmark numbers once you run `scripts/run-benchmark.mts` and collect the 10 closed sets.

---

## 0:00 – 0:20 | The problem (Show `/` Start screen)
"Online shops are starting to run separate AI agents for promo codes, late-delivery refunds and support credits. Each agent follows its own rules, and each giveaway looks fine alone. Take a ₹1,000 product that costs ₹750 — you start with ₹250 profit. A ₹100 promo, a ₹100 late refund and a ₹100 support credit add up to ₹300, leaving a ₹50 loss. Nobody broke their own rule."

## 0:20 – 0:45 | Sample agents and loss path (Click "Test sample agents")
"This is Overgive — find where your AI agents give away too much, together. With one click on Test sample agents — no login and no AI call — it loads those three rules and runs a deterministic search in your browser. Here is the exact sequence: base profit ₹250, after the late refund ₹150, after the promo ₹50, and after the support credit minus ₹50. If you enter per-agent plain-English instructions instead, Overgive extracts candidate rules with exact verbatim quotes, rejects anything not in that agent's text, and blocks the search until you confirm every rule."

## 0:45 – 1:10 | Agent replay (Scroll to Agent replay section)
"Next, we check whether real agents actually take that path. Agent replay puts each agent in an in-memory fake shop with no payment keys, gives each agent only its own instructions, and never tells them to cause a loss. It checks each tool call against the confirmed rules and reports honestly how many times a combined leak happened — including zero. Right now you're seeing an Example run so the demo works even without an API key."

## 1:10 – 1:35 | Shared limit (Scroll to Suggested shared limit)
"To prevent the combination, Overgive reserves full money for must-be-paid rules like refunds — ₹100 here — and suggests one shared ₹150 order budget for discounts and credits. Re-running the search shows lowest profit is ₹0 in every order of steps, and you can test normal customer sequences to see what gets reduced. Overgive only suggests this budget; it never touches your live shop."

## 1:35 – 2:00 | Past orders, results and honest limits (Show `/leak-report` sample briefly)
"Overgive also checks past order CSVs locally in your browser — files never leave your device — and shows combined losses separately from returns and review orders. A few honest limits: profit here excludes shipping, payment fees, tax and ads; the search only checks up to your step limit and never calls a setup 'safe'; and our benchmark has [insert your measured open + closed results once run] across a small 30-set sample. Thanks for watching."

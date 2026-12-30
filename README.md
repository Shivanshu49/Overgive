<div align="center">
  <img src="docs/images/logo.svg" alt="Overgive logo" width="72" height="72" />

  <h1>Overgive</h1>

  <p>Find where your AI agents give away too much, together.</p>

  <p>
    <a href="https://github.com/Shivanshu49/Overgive/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Shivanshu49/Overgive/ci.yml?branch=master&label=CI" alt="CI status" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0f5c5c" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/node-22%2B-0f5c5c" alt="Node.js 22 or newer" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-0f5c5c" alt="TypeScript 5.9" />
  </p>

  <p>
    <a href="#why-overgive">Why Overgive</a> |
    <a href="#quick-start">Quick start</a> |
    <a href="#features">Features</a> |
    <a href="#screenshots">Screenshots</a> |
    <a href="#how-it-works">How it works</a> |
    <a href="#contributing">Contributing</a>
  </p>
</div>

![Overgive pre-launch loss path showing three valid giveaway rules combining into a ₹50.00 loss](docs/images/hero-loss-path.png)

## Why Overgive

Each AI agent follows its own rule, but together the discount, refund and credit can give away more than the shop approved.

A customer buys a ₹1,000.00 product that costs the shop ₹750.00. Three agents each give ₹100.00:

| Item | Amount |
| --- | ---: |
| Profit before giveaways | ₹250.00 |
| Promo discount | -₹100.00 |
| Late-delivery refund | -₹100.00 |
| Support credit | -₹100.00 |
| **Final profit** | **-₹50.00** |

Any two of these still leave ₹50.00 profit. All three together lose money, and no single agent can see it.

Other tools solve nearby problems:

- **Profit dashboards** show the loss after the order closes.
- **AI testing tools** usually check how an agent behaves, not the combined cost of several agents on one order.
- **Promo engines** control coupon stacking, but usually do not count refunds and support credits.

Overgive checks all three together before launch, then suggests one shared limit per order.

## Quick start

Install Node.js 22 or newer and npm before you start.

```bash
git clone https://github.com/Shivanshu49/Overgive.git
cd Overgive
npm ci
npm run dev
```

Open `http://localhost:3000`. Select `Test sample agents` to open the sample loss path and Example run in one click with no AI call. Select `Check past orders` and `Load sample data` to open the browser-only sample leak report in two clicks.

For optional Claude API extraction, live agent replay, Upstash Redis rate limits, same-origin `NEXT_PUBLIC_SITE_URL` rules and Sentry setup, read [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Features

- **Add your agent rules.** Paste the instructions and Claude finds the giveaway rules, with the exact quote for each one. No API key? Enter the rules in a form.
- **Stay in control.** Confirm, edit or remove each rule before the search starts.
- **Find the loss.** See the shortest and the largest combination of rules that loses money.
- **Get a shared limit.** See a suggested budget per order and which giveaways it reduces.
- **Replay the loss.** Test if separate agents cause it in a fake shop, or inspect the sample Example run.
- **Check past orders.** Load two CSV files to find combined losses that already happened. The files stay in your browser.
- **See the math.** Open any past order to see each step of the calculation.

## Screenshots

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/feature-start.png" alt="Overgive start screen with worked example" />
      <p align="center">Start screen with the ₹1,000.00 worked example</p>
    </td>
    <td width="50%">
      <img src="docs/images/feature-confirm-rules.png" alt="Confirm extracted rules beside exact quotes" />
      <p align="center">Confirm extracted rules beside exact quotes</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/images/feature-shared-limit.png" alt="Suggested shared order budget and reduced giveaways" />
      <p align="center">Suggested shared budget and affected giveaways</p>
    </td>
    <td width="50%">
      <img src="docs/images/feature-leak-report.png" alt="Browser-only past-order leak report" />
      <p align="center">Browser-only past-order leak report</p>
    </td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  A["Agent instructions or rule form"] --> B["Confirm rules and events"]
  B --> C["Pure TypeScript engine (src/engine/)"]
  C --> D["Loss paths and shared budget"]
  D --> E["Optional fake-shop replay"]
  F["orders.csv and giveaways.csv"] --> G["Browser Web Worker (in memory)"]
  G --> C
  C --> H["Past-order leak report"]
```

Both paths share one pure TypeScript engine in `src/engine/` with exact integer minor units (paise or cents) and zero network, clock, random or AI calls. AI can read the rules, but only the engine decides if there is a loss.

Honest limits and recorded results:

- Profit equals list price minus product cost minus giveaways and excludes shipping, payment fees, tax and ad spend.
- Search covers only confirmed rules, selected events, `maxSteps` and 200,000 states, and shared limits are suggestions rather than live store enforcement.
- Fixture suites, 1,100 property test runs and 20 of 20 open benchmark sets pass in this repository. Closed benchmarks, live Claude runs and owner interviews are not yet recorded. Read full details in [docs/LIMITS-AND-RESULTS.md](docs/LIMITS-AND-RESULTS.md).

## Contributing

- Run `npm run check`, `npx playwright install chromium` (first run only) and `npm run test:e2e` before you open a pull request.
- Follow the project scope and pure engine boundaries in [AGENTS.md](AGENTS.md) and [docs/02-ARCHITECTURE.md](docs/02-ARCHITECTURE.md).
- Do not commit secrets, `.env` files or real customer CSV files.

## License

MIT License. Copyright (c) 2026 Shivanshu Dixit. See [LICENSE](LICENSE) for full terms.

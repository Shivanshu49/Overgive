# UI and UX

## Start
One sentence, one main button "Test sample agents", and a second action "Check
past orders". "Test sample agents" shows the sample loss path in one click and
makes no AI call. Show "Check past orders" only from Stage 4 (task 4.2).

## Main path: agent test
1. **Agent instructions:** paste the text for each agent. Before sending, say
   that this text goes to the Claude API. Before a replay, say that invented
   events and fake shop results also go there.
2. **Confirm rules:** each quote beside its rule, and all unparsed text. The
   user confirms, edits or removes each rule and selects the possible events.
3. **Loss path:** the steps, with the profit after each step.
4. **Agent replay:** "leak occurred in X of 10 runs", including 0.
5. **Shared limit:** the suggested budget, the new search result and each
   giveaway that the budget reduces in the normal examples. Say that Crossfire
   suggests the budget and does not enforce it.

"Loss path" is the feature name in these documents. In the UI, say "loss" only
if profit < 0. Otherwise say "below your limit".

Stage 2 builds the Start screen, the sample agents, the rule form, the loss path
and the shared limit. Stage 3 adds the agent instructions, the confirmation and
the agent replay.

## Second path: past orders (Stage 4)
1. **Upload:** two file areas, templates, sample data, the two double-count
   rules, and the text "Your files stay in this browser".
2. **Check:** valid rows, rejected rows and reasons. The user can continue
   with valid rows after a clear warning.
3. **Report:** main number, top combinations, then the order list.
4. **Order detail:** a step-by-step calculation from price to final profit.

## Leak report text
Main number example: "₹150.01 lost across 3 orders because giveaways
combined." Show the currency from the file. Show separate, smaller numbers for
single leaks, orders already below the limit, and orders to review.

Do not add NEEDS_REVIEW orders to a loss number.

## Look
- Plain, calm and easy to scan. Use one accent color.
- No purple gradients, glows, emoji labels, fake testimonials or fake logos.
- Use tabular numerals and align money to the right.
- Do not use color alone to show a status. Add text.
- Money stays readable in light and dark mode.

## States
Design empty, loading, partial-error, full-error and success states. Each
error says what happened and what to do next. Never show a stack trace.
For zero leaks, say: "No combined leaks found in the valid orders."

## Interaction
- Give feedback in less than 400 ms. Show progress for longer work.
- Click and touch targets are at least 44 px.
- Use one standout action on each screen and keep choices few.
- Animate only transform and opacity, for 100 to 400 ms. Exits are faster.
- Do not use linear easing for movement. Never use an animation over 500 ms.
- Stagger related items by 30 to 50 ms, for the first report view only.
- Open a detail view from the row that the user selected.
- Animations never block input. Follow `prefers-reduced-motion`.
- Use hover effects only on devices that support hover.
- Spend the most polish on the moment when the report appears.

## Accessibility and size
Meet WCAG 2.2 AA. All actions work with a keyboard. Test at 360, 768 and
1440 px. Use a real table for tabular data. Virtualize lists above 200 rows,
or use pages of 50 rows.

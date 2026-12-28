# UI and UX

## Main path
1. **Start:** one sentence, one main button "Try sample data", and a second
   action "Use my files".
2. **Upload:** two file areas, templates, the two double-count rules, and the
   text "Your files stay in this browser".
3. **Check:** valid rows, rejected rows and reasons. The user can continue
   with valid rows after a clear warning.
4. **Report:** main number, top combinations, then the order list.
5. **Order detail:** a step-by-step calculation from price to final profit.

## Report text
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

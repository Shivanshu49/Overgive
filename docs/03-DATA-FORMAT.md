# Data format

Files are UTF-8 CSV with a header row. Accept a UTF-8 byte order mark. Trim
spaces around values. Column order does not matter. Ignore unknown columns,
but list their names in the import summary.

## orders.csv
| Column | Required | Rule |
|---|---|---|
| order_id | yes | text, unique |
| customer_id | yes | anonymous ID, not an email, phone or name |
| ordered_at | yes | `YYYY-MM-DD` or ISO 8601 with time zone |
| currency | yes | INR, USD, EUR or GBP; one currency in both files |
| price | yes | list price before all giveaways, 0 or more |
| cost | yes | total product cost, 0 or more |
| item_returned | no | `true` or `false`; empty means `false` |

## giveaways.csv
| Column | Required | Rule |
|---|---|---|
| giveaway_id | yes | text, unique |
| order_id | yes | the order that caused the giveaway |
| type | yes | `discount`, `refund` or `credit_used` |
| source | yes | who or what gave it, for example `SUPPORT` |
| amount | yes | more than 0 |
| occurred_at | yes | same rule as ordered_at |

## Two rules that prevent double counting
1. `price` is the price before the discount. Do not enter a price that
   already includes the discount.
2. Record a credit only after the customer uses it. Link it to the order that
   caused the credit, not the order where the customer spent it. Do not also
   subtract it from the later order.

Show these two rules on the upload screen.

## Amount text
Accept `1000`, `1000.5` and `1000.50`. Reject commas, currency symbols,
exponents, negative values and more than 2 decimal places. Convert text to
minor units with string or integer operations. Do not use `parseFloat`.

## Row problems
Return `{ file, rowNumber, column, code, message }`. The header is row 1.

| Code | When |
|---|---|
| MISSING_COLUMN | A required column is absent. Stop the import. |
| MISSING_VALUE | A required value is empty. |
| INVALID_AMOUNT | The amount does not follow the rules. |
| INVALID_DATE | The date is not valid. |
| INVALID_TYPE | The giveaway type is not allowed. |
| INVALID_BOOLEAN | item_returned is not valid. |
| UNSUPPORTED_CURRENCY | The currency is not in the list. |
| MIXED_CURRENCY | The row differs from the first valid order's currency. |
| DUPLICATE_ID | The ID occurred in an earlier valid row. Keep the first. |
| UNKNOWN_ORDER | The giveaway names an order that is not valid or present. |

Report the first problem in each row, in table column order. Check DUPLICATE_ID
and UNKNOWN_ORDER only after the row's own values are valid. Check
DUPLICATE_ID before UNKNOWN_ORDER.

If a giveaway row is rejected for any reason except DUPLICATE_ID, and its
order_id matches a valid order, mark that order as INCOMPLETE_DATA. Its profit
is not reliable.

## Real shop exports
Shop exports have different columns. Do not guess their format. Add an
importer only after you have a real, anonymous sample and its documentation.
Until then, provide downloadable templates of the two files.

## Agent test rules and events
Agent test rules and events are validated with Zod (`src/engine/rules.ts`).

| Field | Required | Rule |
|---|---|---|
| id | yes | unique rule ID |
| source | yes | agent or source name |
| type | yes | `discount`, `refund` or `credit_used` |
| amount | yes | `{ kind: "fixed", minor }` (integer > 0) or `{ kind: "percent", percent, maxMinor? }` (percent > 0 to 100, max 2 decimal places) |
| event | yes | trigger event name, for example `ORDER_PLACED` |
| maxUses | yes | whole number from 1 to 10 |
| minPrice | no | integer minor units, 0 or more |
| blockedBy | no | list of rule IDs that block this rule if already used (default `[]`) |
| mustBePaid | no | boolean; defaults to `true` for refunds and `false` for other types |
| upTo | no | boolean; `true` marks an "up to" amount (search uses the maximum; replay accepts any integer minor amount from 1 to the maximum) |

Optional `eventPhases` maps an event name to `"at_checkout"` or
`"after_checkout"`. Default phases in the UI are:

- `ORDER_PLACED`: `"at_checkout"`
- `DELIVERED_LATE`: `"after_checkout"`
- `COMPLAINT`: `"after_checkout"`

Users can set either phase for custom events. When `eventPhases` is omitted in
engine input, no checkout-phase restriction applies.

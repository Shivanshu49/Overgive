# Crossfire Benchmark Results and Error Report (Tasks 5.5 and 5.6)

Status: **Partial — WAITING FOR USER** for the 10 externally authored closed sets (Task 5.2) and live Claude API runs with a user-approved key and spending limit.

## Sample size and validity rules
- 30 rule sets (20 open + 10 closed) is a small sample. Treat results as directional evidence, not universal proof.
- Hand-made labels are checked independently by brute-force enumeration (`tests/helpers/brute-force-search.ts`), never by Crossfire's own search output.
- After any code change, run the full benchmark and test suite again.
- If you fix Crossfire code because of an error found on `benchmark/closed-sets.json`, that set is no longer closed. Record the change honestly here.
- If the single-prompt AI baseline performs as well as or better than Crossfire, publish that fact directly here.

## Measured results recorded in this repo

### Open set (20 sets: 10 leak, 10 no-leak within 6 steps)
Structured rules on 20 open sets only. 0 closed sets and 0 AI runs measured.

| Method | Runs/case | TP | FP | TN | FN | Precision | Recall | False alarms | Extraction errors | Search errors | Avg time | Est. cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Crossfire deterministic search (structured rules) | 1 | 10 | 0 | 10 | 0 | 1.00 | 1.00 | 0 | N/A | 0 | < 1 ms | \$0.00 |
| Crossfire AI extraction + search | 3 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |
| Single-prompt AI baseline (`benchmark/BASELINE-PROMPT.md`) | 3 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | N/A | Pending | Pending | Pending |

### Closed set (10 sets: 5 leak, 5 no-leak within 6 steps — external author)
| Method | Runs/case | TP | FP | TN | FN | Precision | Recall | False alarms | Extraction errors | Search errors | Avg time | Est. cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Crossfire deterministic search (structured rules) | 1 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | N/A | Pending | Pending | \$0.00 |
| Crossfire AI extraction + search | 3 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending | Pending |
| Single-prompt AI baseline (`benchmark/BASELINE-PROMPT.md`) | 3 | Pending | Pending | Pending | Pending | Pending | Pending | Pending | N/A | Pending | Pending | Pending |

## Error analysis
- **Crossfire deterministic search (open 20 sets):** 0 wrong results (`tests/benchmark/runner.test.ts` verified all 20 cases against independently checked hand labels).
- **Live AI extraction, single-prompt baseline, and closed sets:** Not yet executed. Once `benchmark/closed-sets.json` is delivered and `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, and `ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true` are configured, run `npx tsx scripts/run-benchmark.mts` and document every wrong prediction here, separating extraction errors from search errors and stating plainly whether the baseline matched or beat Crossfire.

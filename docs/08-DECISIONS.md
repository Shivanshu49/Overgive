# Decisions

Add new decisions at the end. Do not delete old ones. Mark a replaced decision
as "Replaced by D-XX".

| ID | Decision | Reason |
|---|---|---|
| D-01 | Find past leaks before testing future rules | Useful without AI agents, and tests if the problem is real |
| D-02 | Process files in the browser in Stages 1 to 3 | Protects merchant data and needs no server |
| D-03 | Store money as integer minor units | Prevents rounding errors |
| D-04 | Use our own CSV format first | Real exports differ and must not be guessed |
| D-05 | Send returned items to review | Stock recovery is unknown |
| D-06 | Do not limit refunds by default | A refund can be a legal duty |
| D-07 | The engine decides; AI only reads and explains | Results must be repeatable |
| D-08 | One step means one giveaway | Easy to explain and count |
| D-09 | Check one order at a time; no 30-day customer view yet | Keeps the first version small |
| D-10 | Use the Claude API as the AI provider in Stage 4 | One provider for rule reading and agent replay |
| D-11 | Use Upstash Redis for rate limits only | In-memory counters are not reliable on serverless hosts |
| D-12 | Host on Vercel | Runs Next.js and the Stage 4 server route without our own server |
| D-13 | Use GitHub Actions for CI | Runs the same checks on every change |
| D-14 | Use Sentry for errors, without merchant data | Launch needs error monitoring, and merchant data must stay private |
| D-15 | No database and no login in Stages 1 to 5 | No stage needs stored user data or accounts |

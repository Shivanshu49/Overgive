# Stage 5: benchmark and launch (approximately 12 hours)

**Start condition:** Stage 4 gate passed. Mark external items (10 closed sets,
live AI runs, Upstash/Sentry/Vercel accounts, deployment, video recording) as
`WAITING FOR USER` without faking results.
**Result:** a public demo and results that another person can repeat.

## Benchmark
- [ ] **5.1 Test sets.** Create 30 rule sets: 15 with a leak and 15 without a
  leak in 6 steps. Include multi-step and unclear cases.
- [ ] **5.2 Separate authors.** Ask another person to write 10 of the 30. Keep
  them closed until the code is final. Record this process.
- [x] **5.3 Labels.** Set labels by hand and check them with the separate
  brute-force code. Do not use Crossfire results as labels.
- [ ] **5.4 Baseline.** Give one AI prompt the same rules, product, events, step
  limit and question. Publish the prompt, model and settings. Use a serious
  prompt, not a weak one.
- [ ] **5.5 Results.** Run AI steps 3 times. Publish counts, precision, recall,
  false alarms, time and cost. Show open and closed sets separately. Separate
  extraction errors from search errors.
- [ ] **5.6 Error report.** Explain every wrong result. If the baseline is as
  good or better, publish that fact.

State that 30 sets is a small sample. After any code change, run all tests
again. If you fix code because of the closed set, it is no longer closed.

## Launch
- [ ] **5.7 Launch checklist.** Complete `docs/07-SECURITY-AND-LAUNCH.md`.
- [ ] **5.8 Demo.** The sample agent test opens in one click with no login. The
  sample leak report can take two clicks. A recorded agent run works if the AI
  service is not available.
- [ ] **5.9 README.** Explain the problem, use, method, results, limits and
  similar tools.
- [ ] **5.10 Release.** Show the user the final build and rollback steps. Deploy
  only after explicit approval. Test the link in a private window and on a
  phone.
- [ ] **5.11 Video.** Prepare a 2-minute script: problem, sample agents, loss
  path, agent replay, shared limit, results and limits. The user records it.

## Gate
Run all checks from a clean install (`npm ci`, `npm run check`, `npm run
test:e2e`). Review the full Stage 5 diff against the documents, fix any
problems, write a short Stage 5 report in `PROGRESS.md`, and present the final
build summary with tasks by status (`DONE`, `BLOCKED`, `WAITING FOR USER`),
decisions, known limits and next steps in order.

# Rollback Steps

Use these steps if a production deployment of Crossfire causes errors or unexpected API spend.

## 1. Stop live AI spend immediately (under 30 seconds)
1. Open the Vercel project environment settings.
2. Set `ANTHROPIC_SPENDING_LIMIT_CONFIRMED=false` (or remove `ANTHROPIC_API_KEY`).
3. Redeploy or promote the last healthy build. Live AI routes immediately return HTTP `503` while the sample agent test, rule form, shared limit and past-order leak report keep working locally in the browser.

## 2. Roll back the deployment on Vercel
1. Open the Vercel Deployments list for Crossfire.
2. Find the previous passing deployment and select **Instant Rollback**.
3. Verify `GET /api/health` returns `{"ok":true,"service":"crossfire"}` with HTTP `200`.
4. Open `/` in a private browser window and confirm "Test sample agents" opens the loss path in one click.

## 3. Roll back in Git (local verification tested)
1. Identify the last good commit SHA with `git log --oneline -n 10`.
2. Create a clean revert commit rather than force-pushing:
   ```bash
   git revert <bad-commit-sha>
   npm ci
   npm run check
   npm run test:e2e
   ```
3. Push only after every check passes and the owner approves the release.

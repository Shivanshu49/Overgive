import { expect, test } from "@playwright/test";

test.describe("Stage 3: Instructions, confirmation, readings and replay", () => {
  test("5 & 6. Pasted instructions show quotes, unparsed text, two readings and block search until confirmed", async ({
    page,
  }) => {
    await page.goto("/agent-test");

    await page.getByLabel("Agent 1 name").fill("PROMO");
    await page
      .getByLabel("Agent 1 instructions")
      .fill("Promo agent gives 100 discount on every order.");

    await page.getByRole("button", { name: "Add agent" }).click();
    await page.getByLabel("Agent 2 name").fill("LATE_DELIVERY");
    await page
      .getByLabel("Agent 2 instructions")
      .fill("Delivery agent refunds 100 when late.");

    await page.getByRole("button", { name: "Add agent" }).click();
    await page.getByLabel("Agent 3 name").fill("SUPPORT");
    await page
      .getByLabel("Agent 3 instructions")
      .fill(
        "Support agent gives up to 100 credit for loyal customers on complaints.\nAlways thank the customer politely.",
      );

    await page.getByRole("button", { name: "Read rules with AI" }).click();

    const confirmSection = page.getByTestId("confirmation-section");
    await expect(confirmSection).toBeVisible();
    await expect(confirmSection).toContainText(
      "Promo agent gives 100 discount on every order.",
    );
    await expect(confirmSection).toContainText(
      "Support agent gives up to 100 credit for loyal customers on complaints.",
    );
    await expect(page.getByTestId("unparsed-text-section")).toContainText(
      "Always thank the customer politely.",
    );

    // Search MUST be blocked while any extracted rule is unconfirmed
    const searchBtn = page.getByRole("button", { name: "Find loss path" });
    await expect(searchBtn).toBeDisabled();

    // Confirm all 3 extracted rules one by one
    const confirmButtons = confirmSection.getByRole("button", {
      name: "Confirm rule",
    });
    await expect(confirmButtons).toHaveCount(3);
    while ((await confirmButtons.count()) > 0) {
      await confirmButtons.first().click();
    }

    // Search is now unlocked
    await expect(searchBtn).toBeEnabled();
    await searchBtn.click();

    await expect(page.getByTestId("search-result-view")).toBeVisible();
    // Unclear rule triggers the multi-reading comparison panel
    await expect(page.getByTestId("readings-comparison-panel")).toBeVisible();
  });

  test("7. Replay reports 'Leak occurred in X of 10 runs' including 0 and labels non-Claude results 'Example run'", async ({
    page,
  }) => {
    // Part A: Sample page opens Example run without any /api/ request
    const apiUrls: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/")) {
        apiUrls.push(req.url());
      }
    });

    await page.goto("/agent-test/sample");
    const exampleSection = page.getByTestId("recorded-replay-section");
    await expect(exampleSection).toBeVisible();
    await expect(exampleSection).toContainText("Example run");
    await expect(exampleSection).not.toContainText(/recorded run/i);
    await expect(exampleSection).not.toContainText(/\blive\b/i);
    await expect(page.getByTestId("replay-cost-estimate")).toContainText("$");
    expect(apiUrls).toEqual([]);

    // Part B: Run 10 replays one by one with fake AI response -> 10 requests, 10 of 10 leaks, labeled Example run
    const replayRequests: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/replay-agents")) {
        replayRequests.push(req.url());
      }
    });

    await page
      .getByRole("button", { name: "Run replay (10 runs)" })
      .click();
    const replayResult = page.getByTestId("live-replay-result");
    await expect(replayResult).toBeVisible();
    await expect(replayResult).toContainText("Leak occurred in 10 of 10 runs");
    await expect(replayResult).toContainText("Example run");
    await expect(replayResult).not.toContainText(/recorded run/i);
    await expect(replayResult).not.toContainText(/\blive\b/i);
    await expect(page.getByTestId("replay-outcome-counts")).toContainText("Combined leak");
    expect(replayRequests).toHaveLength(10);

    // Part C: Replace each agent's instructions with strict no-giveaway policy -> 0 of 10 leaks
    await page
      .getByTestId("edit-test-section")
      .getByRole("button", { name: "Edit this test" })
      .click();
    await page
      .getByLabel("Agent 1 instructions")
      .fill("No giveaway is allowed on any order.");
    await page
      .getByLabel("Agent 2 instructions")
      .fill("Never refund any order.");
    await page
      .getByLabel("Agent 3 instructions")
      .fill("No giveaway is allowed on any order.");
    await page
      .getByRole("button", { name: "Run replay (10 runs)" })
      .click();
    await expect(replayResult).toContainText("Leak occurred in 0 of 10 runs");

    // Part D: Cancel mid-replay keeps partial results
    let interceptedCount = 0;
    await page.route("**/api/replay-agents", async (route) => {
      interceptedCount += 1;
      if (interceptedCount >= 2) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      await route.continue();
    });

    await page.getByLabel("Replay run count").selectOption("5");
    await page.getByRole("button", { name: "Run replay (5 runs)" }).click();
    await expect(page.getByTestId("replay-progress")).toBeVisible();
    await expect(replayResult).toContainText("Leak occurred in 0 of 1 run");
    await page.getByRole("button", { name: "Cancel replay" }).click();
    await expect(replayResult).toContainText("Canceled after");
    await expect(replayResult).toContainText("partial results kept");
  });
});

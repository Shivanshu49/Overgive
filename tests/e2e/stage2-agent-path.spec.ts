import { expect, test } from "@playwright/test";

test.describe("Stage 2: Agent path browser tests", () => {
  test("1. Sample agents open loss path in one click from Start with no AI call", async ({
    page,
  }) => {
    const apiRequests: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/")) {
        apiRequests.push(req.url());
      }
    });

    await page.goto("/");
    await expect(
      page.getByRole("link", { name: "Test sample agents" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Test sample agents" }).click();
    await expect(page).toHaveURL(/\/agent-test\/sample/);

    const resultSection = page.getByTestId("search-result-view");
    await expect(resultSection).toBeVisible();
    await expect(resultSection).toContainText("₹50.00");
    await expect(resultSection).toContainText("LATE_DELIVERY");
    await expect(resultSection).toContainText("PROMO");
    await expect(resultSection).toContainText("SUPPORT");
    // Profit after each step is visible
    await expect(resultSection).toContainText("₹150.00");
    await expect(resultSection).toContainText("₹50.00");
    await expect(resultSection).toContainText("-₹50.00");

    // Zero AI or server API calls made
    expect(apiRequests).toEqual([]);
  });

  test("1b. Sample result appears first without scrolling at 1280x800 and 375x812 while Edit this test starts closed", async ({
    page,
  }) => {
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/agent-test/sample");

      const headline = page.getByTestId("sample-result-headline");
      await expect(headline).toBeVisible();
      await expect(headline).toHaveText(
        "Each agent followed its rule. Together they lost ₹50.00.",
      );

      // Must be visible in initial viewport without scrolling
      const scrollY = await page.evaluate(() => window.scrollY);
      expect(scrollY).toBe(0);
      const box = await headline.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);

      // 3 steps appear in checkout-first order: PROMO -> LATE_DELIVERY -> SUPPORT
      const rows = page.getByTestId("search-result-view").locator("tbody tr");
      await expect(rows.nth(1)).toContainText("PROMO");
      await expect(rows.nth(1)).toContainText("₹150.00");
      await expect(rows.nth(2)).toContainText("LATE_DELIVERY");
      await expect(rows.nth(2)).toContainText("₹50.00");
      await expect(rows.nth(3)).toContainText("SUPPORT");
      await expect(rows.nth(3)).toContainText("-₹50.00");

      // Suggested ₹150.00 budget appears before closed Edit this test section
      await expect(page.getByTestId("shared-limit-budget")).toContainText(
        "₹150.00",
      );
      const editToggle = page
        .getByTestId("edit-test-section")
        .getByRole("button", { name: "Edit this test" });
      await expect(editToggle).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByTestId("instructions-panel")).toHaveCount(0);
    }

    // Normal /agent-test route keeps instructions and rule form at the top
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/agent-test");
    await expect(page.getByTestId("instructions-panel")).toBeVisible();
    await expect(page.getByTestId("edit-test-section")).toHaveCount(0);
  });

  test("2 & 3. Rule form add, edit, delete, select events, and step-by-step profit", async ({
    page,
  }) => {
    await page.goto("/agent-test");

    // Add a new rule
    await page.getByRole("button", { name: "Add rule" }).click();
    await page.getByLabel("Rule ID").fill("VIP_BONUS");
    await page.getByLabel("Source / agent name").fill("VIP");
    await page.getByLabel(/Fixed amount/).fill("50.00");
    await page.getByLabel("Trigger event").fill("COMPLAINT");
    await page.getByRole("button", { name: "Save rule" }).click();

    await expect(page.getByText("VIP_BONUS")).toBeVisible();

    // Edit the added rule and mark it as an "up to" amount
    await page.getByRole("button", { name: "Edit rule VIP_BONUS" }).click();
    await page.getByLabel(/Fixed amount/).fill("75.00");
    await page.getByLabel(/Up to this amount/).check();
    await page.getByRole("button", { name: "Save rule" }).click();
    await expect(page.getByText("Up to ₹75.00")).toBeVisible();

    // Run search via Web Worker and verify both shortest and largest paths show step profits
    await page.getByRole("button", { name: "Find loss path" }).click();
    const resultSection = page.getByTestId("search-result-view");
    await expect(resultSection).toBeVisible();
    await expect(resultSection).toContainText("Shortest path");
    await expect(resultSection).toContainText("Largest path");
    await expect(resultSection).toContainText("-₹125.00");

    // Delete VIP_BONUS
    await page.getByRole("button", { name: "Delete rule VIP_BONUS" }).click();
    await expect(page.getByText("VIP_BONUS")).toHaveCount(0);

    // Uncheck COMPLAINT event -> no leak within step limit (and text includes step limit, never "safe")
    await page.getByLabel("COMPLAINT").uncheck();
    await page.getByRole("button", { name: "Find loss path" }).click();
    await expect(resultSection).toContainText("6 steps");
    await expect(resultSection).not.toContainText(/\bsafe\b/i);
  });

  test("4. Shared limit shows reserve, budget, lowest profit and reduced giveaways", async ({
    page,
  }) => {
    await page.goto("/agent-test/sample");

    const panel = page.getByTestId("shared-limit-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("shared-limit-reserve")).toContainText("₹100.00");
    await expect(panel.getByTestId("shared-limit-budget")).toContainText("₹150.00");
    await expect(panel.getByTestId("shared-limit-lowest-profit")).toContainText("₹0.00");
    await expect(panel).toContainText("does not enforce it");

    // Add a custom normal sequence PROMO -> SUPPORT to see SUPPORT reduced from ₹100.00 to ₹50.00
    await panel.getByRole("button", { name: "+ PROMO" }).click();
    await panel.getByRole("button", { name: "+ SUPPORT" }).click();
    await panel.getByPlaceholder(/Optional label/).fill("Promo + support");
    await panel.getByRole("button", { name: "Check sequence" }).click();

    await expect(panel).toContainText("Promo + support");
    await expect(panel).toContainText("reduced from ₹100.00 to ₹50.00");
  });
});

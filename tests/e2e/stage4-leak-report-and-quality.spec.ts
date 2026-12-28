import path from "node:path";
import { expect, test } from "@playwright/test";

const STAGE1_DIR = path.resolve(__dirname, "../../fixtures/stage1");
const STAGE1_BAD_DIR = path.resolve(__dirname, "../../fixtures/stage1-bad");

test.describe("Stage 4: Leak report and cross-path quality tests", () => {
  test("8. Sample data to report to order detail and link to rule form (2 clicks from Start)", async ({
    page,
  }) => {
    await page.goto("/");

    // Click 1: Check past orders
    await page.getByRole("link", { name: "Check past orders" }).first().click();
    await expect(page).toHaveURL(/\/leak-report/);
    await expect(page.getByText("Your files stay in this browser")).toBeVisible();

    // Click 2: Load sample data
    await page.getByRole("button", { name: "Load sample data" }).click();

    const headline = page.getByTestId("report-main-headline");
    await expect(headline).toBeVisible();
    await expect(headline).toContainText(
      "₹150.01 lost across 3 orders because giveaways combined.",
    );

    // Separate smaller numbers visible and NEEDS_REVIEW excluded from loss
    await expect(page.getByTestId("summary-single-leak")).toContainText("₹50.00");
    await expect(page.getByTestId("summary-base-loss")).toContainText("₹20.00");
    await expect(page.getByTestId("summary-ok")).toContainText("3");
    await expect(page.getByTestId("summary-needs-review")).toContainText("2");

    // Expand order detail from row O-01
    const o1Row = page.locator("tr", { hasText: "O-01" }).first();
    await o1Row.getByRole("button", { name: "View steps" }).click();
    const detail = page.getByTestId("order-detail-O-01");
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("₹1,000.00");
    await expect(detail).toContainText("-₹750.00");
    await expect(detail).toContainText("-₹50.00");

    // Link from top leak group (PROMO + SUPPORT) to rule form with blank amount/event
    const groupsSection = page.getByTestId("leak-groups-section");
    await groupsSection
      .getByRole("button", { name: "Test in rule form" })
      .first()
      .click();

    await expect(page).toHaveURL(/\/agent-test#sources=PROMO,SUPPORT/);
    const prefill = page.getByTestId("prefilled-sources-panel");
    await expect(prefill).toBeVisible();
    await expect(prefill).toContainText("does not guess amounts or events");
    const amountInputs = prefill.getByPlaceholder("Enter amount");
    await expect(amountInputs).toHaveCount(2);
    await expect(amountInputs.nth(0)).toHaveValue("");
    await expect(amountInputs.nth(1)).toHaveValue("");
  });

  test("9 & 12. Upload fixtures/stage1/ matches expected totals and zero network requests contain order contents", async ({
    page,
  }) => {
    const leakedNetworkPayloads: string[] = [];
    const sensitiveTokens = ["O-01", "C-01", "G-01", "99.99", "25.01", "LATE_DELIVERY"];

    page.on("request", (req) => {
      const urlAndBody = `${req.url()} ${req.postData() ?? ""}`;
      for (const token of sensitiveTokens) {
        if (urlAndBody.includes(token)) {
          leakedNetworkPayloads.push(`${req.method()} ${req.url()}`);
        }
      }
    });

    await page.goto("/leak-report");

    await page
      .getByLabel("1. orders.csv")
      .setInputFiles(path.join(STAGE1_DIR, "orders.csv"));
    await page
      .getByLabel("2. giveaways.csv")
      .setInputFiles(path.join(STAGE1_DIR, "giveaways.csv"));

    await page.getByRole("button", { name: "Check uploaded files" }).click();

    await expect(page.getByTestId("report-main-headline")).toContainText(
      "₹150.01 lost across 3 orders because giveaways combined.",
    );

    // Change floor to 100.00 -> matches floor=10000 expected.json (₹450.00 across 3 orders)
    await page.getByLabel(/Lowest acceptable profit/).fill("100.00");
    await expect(page.getByTestId("report-main-headline")).toContainText(
      "₹450.00 below your limit across 3 orders because giveaways combined.",
    );

    // Navigate via hash fragment to agent-test and ensure zero network requests carried order data
    await page
      .getByTestId("leak-groups-section")
      .getByRole("button", { name: "Test in rule form" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/agent-test#sources=/);

    expect(leakedNetworkPayloads).toEqual([]);
  });

  test("10. Upload fixtures/stage1-bad/ surfaces all 13 row problems and allows continuing with valid orders", async ({
    page,
  }) => {
    await page.goto("/leak-report");

    await page
      .getByLabel("1. orders.csv")
      .setInputFiles(path.join(STAGE1_BAD_DIR, "orders.csv"));
    await page
      .getByLabel("2. giveaways.csv")
      .setInputFiles(path.join(STAGE1_BAD_DIR, "giveaways.csv"));

    await page.getByRole("button", { name: "Check uploaded files" }).click();

    const problemsTable = page.getByTestId("import-problems-table");
    await expect(problemsTable).toBeVisible();
    await expect(problemsTable).toContainText("Row problems (13)");
    for (const code of [
      "DUPLICATE_ID",
      "INVALID_AMOUNT",
      "MISSING_VALUE",
      "INVALID_DATE",
      "MIXED_CURRENCY",
      "UNSUPPORTED_CURRENCY",
      "INVALID_BOOLEAN",
      "UNKNOWN_ORDER",
      "INVALID_TYPE",
    ]) {
      await expect(problemsTable).toContainText(code);
    }

    // Incomplete order B-08 explicitly flagged
    await expect(page.getByTestId("import-check-section")).toContainText("B-08");

    // Continue with the 2 valid orders after warning
    await page
      .getByRole("button", { name: /Continue with 2 valid orders/ })
      .click();
    await expect(page.getByTestId("leak-report-view")).toBeVisible();
    await expect(page.getByTestId("report-main-headline")).toContainText(
      "No combined leaks found in the valid orders.",
    );
  });

  test("11. Keyboard-only main path, three viewports (360, 768, 1440) and reduced motion", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Reduced motion check
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    // Keyboard-only navigation to "Test sample agents"
    const sampleLink = page.getByRole("link", { name: "Test sample agents" });
    await sampleLink.focus();
    await expect(sampleLink).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/agent-test\/sample/);
    await expect(page.getByTestId("search-result-view")).toBeVisible();

    // Verify no horizontal overflow at 360, 768 and 1440 px across key routes
    for (const route of ["/", "/agent-test/sample", "/leak-report"]) {
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(route);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
        );
        expect(
          overflow,
          `Route ${route} should not overflow horizontally at ${width}px`,
        ).toBe(false);
      }
    }

    expect(pageErrors).toEqual([]);
  });
});

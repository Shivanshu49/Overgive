import { expect, test } from "@playwright/test";

test.describe("Stage 5.8: Demo reliability, security headers and launch pages", () => {
  test("sample agent test works in 1 click and shows recorded run when AI route returns 503", async ({
    page,
  }) => {
    await page.route("**/api/replay-agents", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          code: "AI_NOT_CONFIGURED",
          error:
            "Live agent replay is waiting for a Claude API key and a confirmed spending limit.",
        }),
      });
    });

    await page.goto("/");
    // 1 click from Start -> sample loss path + recorded example run
    await page.getByRole("link", { name: "Test sample agents" }).click();
    await expect(page).toHaveURL(/\/agent-test\/sample/);
    await expect(page.getByTestId("search-result-view")).toBeVisible();
    await expect(page.getByTestId("recorded-replay-section")).toBeVisible();
    await expect(page.getByTestId("recorded-replay-section")).toContainText(
      "Recorded run — Example run (not live)",
    );

    // Clicking live replay while AI service returns 503 displays clear message and keeps recorded run usable
    await page
      .getByRole("button", { name: "Run live replay (10 runs)" })
      .click();
    await expect(
      page.getByTestId("agent-replay-panel").getByRole("alert"),
    ).toContainText("Claude API key");
    await expect(page.getByTestId("recorded-replay-section")).toBeVisible();
  });

  test("security headers, health route, privacy/terms, SEO routes, 404 and zero cookies", async ({
    page,
    request,
  }) => {
    const homeRes = await request.get("/");
    expect(homeRes.status()).toBe(200);
    const headers = homeRes.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("no-referrer");

    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ ok: true, service: "crossfire" });

    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("Sitemap:");

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("/agent-test/sample");

    // Custom 404
    const notFound = await page.goto("/this-route-does-not-exist");
    expect(notFound?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    // Footer links to /privacy and /terms work and set zero cookies
    await page.goto("/");
    await page.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy/);
    await expect(page.getByRole("heading", { name: "Privacy policy" })).toBeVisible();

    await page.getByRole("link", { name: "Terms" }).click();
    await expect(page).toHaveURL(/\/terms/);
    await expect(page.getByRole("heading", { name: "Terms of use" })).toBeVisible();

    const cookies = await page.context().cookies();
    expect(cookies).toEqual([]);
  });
});

import { expect, test } from "@playwright/test";

test.describe("Stage 5.8: Demo reliability, security headers and launch pages", () => {
  test("sample agent test works in 1 click and shows Example run when AI route returns 503", async ({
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
            "Agent replay is waiting for a Claude API key and a confirmed spending limit.",
        }),
      });
    });

    await page.goto("/");
    // 1 click from Start -> sample loss path + Example run
    await page.getByRole("link", { name: "Test sample agents" }).click();
    await expect(page).toHaveURL(/\/agent-test\/sample/);
    await expect(page.getByTestId("search-result-view")).toBeVisible();
    const exampleSection = page.getByTestId("recorded-replay-section");
    await expect(exampleSection).toBeVisible();
    await expect(exampleSection).toContainText("Example run");
    await expect(exampleSection).not.toContainText(/recorded run/i);
    await expect(exampleSection).not.toContainText(/\blive\b/i);

    // Clicking replay while AI service returns 503 displays clear message and keeps Example run usable
    await page
      .getByRole("button", { name: "Run replay (10 runs)" })
      .click();
    await expect(
      page.getByTestId("agent-replay-panel").getByRole("alert"),
    ).toContainText("Claude API key");
    await expect(exampleSection).toBeVisible();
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
    expect(await health.json()).toEqual({ ok: true, service: "overgive" });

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

  test("self-hosted fonts make zero remote requests, sticky bar hides on mobile, and scroll reveals never stick hidden", async ({
    page,
  }) => {
    const remoteFontRequests: string[] = [];
    const localWoff2Requests: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (
        url.includes("fonts.googleapis.com") ||
        url.includes("fonts.gstatic.com")
      ) {
        remoteFontRequests.push(url);
      }
      if (url.includes("/_next/static/media/") && url.endsWith(".woff2")) {
        localWoff2Requests.push(url);
      }
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");
    await page.goto("/agent-test/sample");
    await expect(page.getByTestId("search-result-view")).toBeVisible();

    // Sticky context strip stays hidden on 360px mobile
    const stickyBar = page.getByRole("region", {
      name: "Current agent test context",
    });
    await expect(stickyBar).toBeHidden();

    // Desktop 1440px shows compact sticky strip and reveals lower panels on scroll
    await page.setViewportSize({ width: 1440, height: 800 });
    await expect(stickyBar).toBeVisible();

    // Ensure dynamic lower panels have finished loading before scrolling through content
    const sharedLimitPanel = page.getByTestId("shared-limit-panel");
    const replayPanel = page.getByTestId("agent-replay-panel");
    await expect(sharedLimitPanel).toBeVisible();
    await expect(replayPanel).toBeVisible();

    await sharedLimitPanel.scrollIntoViewIfNeeded();
    await replayPanel.scrollIntoViewIfNeeded();

    // Auto-retrying assertions on the actual .cf-scroll-reveal wrappers
    await expect(
      page.locator('.cf-scroll-reveal[data-reveal="hidden"]'),
    ).toHaveCount(0);
    await expect(
      page.locator(".cf-scroll-reveal", { has: sharedLimitPanel }),
    ).toHaveCSS("opacity", "1");
    await expect(
      page.locator(".cf-scroll-reveal", { has: replayPanel }),
    ).toHaveCSS("opacity", "1");

    expect(remoteFontRequests).toEqual([]);
    expect(localWoff2Requests.length).toBeGreaterThan(0);
  });
});

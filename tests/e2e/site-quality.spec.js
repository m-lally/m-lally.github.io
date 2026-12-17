const { test, expect } = require("@playwright/test");

test.describe("static readability and accessibility", () => {
  test("content and navigation remain readable without JavaScript", async ({
    browser
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: "Marc Lally" })
    ).toBeVisible();
    await expect(page.locator(".experience-entry")).toHaveCount(16);
    await expect(page.locator(".experience-entry h3")).toHaveCount(16);
    await expect(page.locator(".experience-entry h4")).toHaveCount(16);
    await expect(page.locator(".experience-entry time")).toHaveCount(31);
    await expect(page.locator(".job-bullets li")).toHaveCount(101);
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Technical Skills & Engineering Expertise"
      })
    ).toBeVisible();
    await expect(page.locator(".tech-category")).toHaveCount(12);
    await expect(
      page.locator('a[href="cv/cv.pdf?v=20260330-5"]')
    ).toHaveCount(2);
    await expect(page.locator("#meetingLink")).toHaveAttribute(
      "href",
      "https://calendly.com/marc-lally/30min"
    );
    await context.close();
  });

  test("skip link, landmarks and accessible names work from the keyboard", async ({
    page
  }) => {
    await page.goto("/");

    const skipLink = page.locator(".skip-link");
    await page.keyboard.press("Tab");
    await expect(skipLink).toBeFocused();
    const skipTop = await skipLink.evaluate(
      (element) => Number.parseFloat(window.getComputedStyle(element).top)
    );
    expect(skipTop).toBeGreaterThanOrEqual(0);

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#content$/);
    await expect(page.locator("main#content")).toBeVisible();

    const audit = await page.evaluate(() => {
      const unnamedLinks = [...document.querySelectorAll("a")]
        .filter(
          (link) =>
            !(link.getAttribute("aria-label") || link.textContent.trim())
        )
        .map((link) => link.outerHTML);
      const iconsMissingHidden = [
        ...document.querySelectorAll("i.fa, i.fas, i.far, i.fab")
      ].filter((icon) => icon.getAttribute("aria-hidden") !== "true").length;
      return {
        h1Count: document.querySelectorAll("h1").length,
        mainCount: document.querySelectorAll("main").length,
        unnamedLinks,
        iconsMissingHidden
      };
    });

    expect(audit.h1Count).toBe(1);
    expect(audit.mainCount).toBe(1);
    expect(audit.unnamedLinks).toEqual([]);
    expect(audit.iconsMissingHidden).toBe(0);
  });
});

test.describe("Calendly booking resilience", () => {
  test("desktop injects Calendly once and opens one popup during rapid clicks", async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    let scriptRequests = 0;
    let stylesheetRequests = 0;

    await page.route(
      "https://assets.calendly.com/assets/external/widget.css",
      async (route) => {
        stylesheetRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: "text/css",
          body: ""
        });
      }
    );
    await page.route(
      "https://assets.calendly.com/assets/external/widget.js",
      async (route) => {
        scriptRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: "application/javascript",
          body: `window.Calendly = {
            initPopupWidget: function (options) {
              window.__calendlyInitCount = (window.__calendlyInitCount || 0) + 1;
              window.__calendlyOptions = options;
            }
          };`
        });
      }
    );

    await page.goto("/");
    await page.evaluate(() => {
      const link = document.getElementById("meetingLink");
      link.click();
      link.click();
      link.click();
    });

    await expect
      .poll(() => page.evaluate(() => window.__calendlyInitCount || 0))
      .toBe(1);
    expect(scriptRequests).toBe(1);
    expect(stylesheetRequests).toBe(1);
    await expect(
      page.locator('script[data-calendly-widget="true"]')
    ).toHaveCount(1);
    await expect(
      page.locator('link[data-calendly-widget="true"]')
    ).toHaveCount(1);
    const options = await page.evaluate(() => window.__calendlyOptions);
    expect(options.url).toContain(
      "https://calendly.com/marc-lally/30min?background_color=11161d"
    );
  });

  test("desktop navigates to Calendly when the widget script fails", async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route(
      "https://assets.calendly.com/assets/external/widget.css",
      (route) =>
        route.fulfill({ status: 200, contentType: "text/css", body: "" })
    );
    await page.route(
      "https://assets.calendly.com/assets/external/widget.js",
      (route) => route.abort()
    );
    await page.route(
      "https://calendly.com/marc-lally/30min",
      (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<html><body>booking fallback</body></html>"
        })
    );

    await page.goto("/");
    await page.click("#meetingLink");

    await page.waitForURL("https://calendly.com/marc-lally/30min");
    await expect(page.locator("body")).toContainText("booking fallback");
  });

  test("mobile keeps the normal booking link and does not load Calendly assets", async ({
    context,
    page
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await context.route("https://calendly.com/marc-lally/30min", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body>booking mobile</body></html>"
      })
    );
    await page.goto("/");

    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.click("#meetingLink")
    ]);
    await popup.waitForURL("https://calendly.com/marc-lally/30min");
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toBe("https://calendly.com/marc-lally/30min");
    await expect(
      page.locator('script[data-calendly-widget="true"]')
    ).toHaveCount(0);
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

test("language and theme switches slide, persist and respect reduced motion", async t => {
  process.env.VITE_API_BASE_URL = "/";
  const config = { logLevel: "error", build: { outDir: "node_modules/.tmp/preferences-test" },
    preview: { host: "127.0.0.1", port: 4320 } };
  await build(config);
  const server = await preview(config);
  t.after(() => server.httpServer.close());
  const browser = await chromium.launch({ channel: process.env.TEST_BROWSER || "msedge", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0], locale: "es-CR",
    serviceWorkers: "block", reducedMotion: "no-preference", viewport: { width: 1366, height: 820 } });
  page.setDefaultTimeout(5000);
  let signedIn = true;
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = {
      "/api/auth/me": { userId: "tester", companyId: "company", fullName: "Test User", role: "Owner" },
      "/api/company-settings": { displayName: "Test", currencySymbol: "$", taxLabel: "IVA", taxPercentage: 13, proformPrefix: "Q" },
    };
    return route.fulfill({ status: signedIn ? 200 : 401, json: data[path] ?? [] });
  });
  const radio = name => page.getByRole("radio", { name, exact: true });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto("/app");
  await page.locator(".dashboard-heading").waitFor();
  assert.ok(await radio("Español").isChecked());
  await page.evaluate(() => {
    window.transitions = [];
    document.addEventListener("transitionrun", event => {
      if (event.target.matches(".preference-switch") && event.pseudoElement === "::before") {
        window.transitions.push(event.propertyName);
      }
      if (event.target === document.documentElement) window.transitions.push("page-" + event.propertyName);
    });
  });
  await radio("Inglés").check();
  await page.getByRole("heading", { name: "Overview" }).waitFor();
  await page.waitForFunction(() => window.transitions.includes("transform"));
  await radio("Dark").check();
  await page.waitForFunction(() => window.transitions.includes("page-background-color") && document.documentElement.classList.contains("dark"));
  await page.reload();
  await radio("English").waitFor();
  assert.ok(await radio("English").isChecked());
  assert.ok(await radio("Dark").isChecked());
  assert.equal(await page.locator("html").getAttribute("lang"), "en");

  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Account menu" }).click();
  await radio("English").focus();
  await page.keyboard.press("ArrowLeft");
  await radio("Claro").check();
  assert.ok(await radio("Español").isChecked());
  assert.ok(await page.evaluate(() => !document.documentElement.classList.contains("dark")));
  assert.ok(await fits());
  assert.equal(await page.locator("#workspace-menu").evaluate(menu => menu.getAnimations({ subtree: true }).length), 0);

  signedIn = false;
  for (const path of ["/login", "/forgot-password"]) {
    await page.goto(path);
    await radio("Español").waitFor();
    assert.ok(await radio("Claro").isChecked());
    assert.ok(await fits(), path);
  }
});

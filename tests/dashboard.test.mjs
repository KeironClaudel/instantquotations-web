import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

test("dashboard sums only accepted quotes by UTC month and currency and counts all statuses", async t => {
  process.env.VITE_API_BASE_URL = "/";
  const config = { logLevel: "error", build: { outDir: "node_modules/.tmp/dashboard-test" },
    preview: { host: "127.0.0.1", port: 4319 } };
  await build(config);
  const months = [];
  let generalRequests = 0;
  const server = await preview({ ...config, plugins: [{
    name: "dashboard-test",
    configurePreviewServer(server) {
      server.middlewares.use("/api", (req, res) => {
        const { pathname, searchParams } = new URL(req.url, "http://localhost");
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        function send(data) { res.end(JSON.stringify(data)); }
        if (pathname === "/auth/me") return send({ userId: "one", companyId: "org", fullName: "Test", role: "Owner" });
        if (pathname === "/company-settings") return send({ displayName: "Test", currencySymbol: "$", taxLabel: "IVA", taxPercentage: 13, proformPrefix: "Q" });
        const from = searchParams.get("fromDate");
        if (pathname !== "/Proforms" || !from) {
          generalRequests++;
          return send([]);
        }
        const page = Number(searchParams.get("page"));
        months.push([from, searchParams.get("toDate"), page]);
        const draft = { id: "draft", currency: "Dollars", total: 500, status: "Draft" };
        if (from !== "2024-02-01") return send([{ ...draft, issuedAtUtc: "2025-01-02T12:00:00Z" }]);
        const item = { status: "Accepted", issuedAtUtc: "2024-02-29T23:59:00Z" };
        const excluded = ["Draft", "Sent", "Rejected", "Expired", "Cancelled"].map(status => ({
          id: status, status, currency: "Colones", total: 100, issuedAtUtc: "2024-02-02T12:00:00Z",
        }));
        const rows = [
          { ...item, id: "a", currency: "Colones", total: 230 },
          { ...item, id: "b", currency: "Dollars", total: 55 },
          { ...item, ...draft },
          ...excluded,
          { ...item, id: "c", currency: "Colones", total: 100 },
        ];
        send({ items: rows.slice((page - 1) * 5, page * 5), totalCount: rows.length, pageSize: 5 });
      });
    },
  }] });
  t.after(() => server.httpServer.close());
  const browser = await chromium.launch({ channel: process.env.TEST_BROWSER || "msedge", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0], locale: "es-CR",
    serviceWorkers: "block", timezoneId: "America/Costa_Rica", viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  await page.clock.setFixedTime(new Date("2025-01-15T01:00:00Z"));
  await page.goto("/app");
  const button = name => page.getByRole("button", { name, exact: true });
  const trigger = page.locator(".dashboard-month-trigger");
  const ready = () => page.locator('.dashboard-month[aria-busy="false"]').waitFor();
  const value = page.locator(".dashboard-month-value");
  await ready();
  assert.deepEqual(months.at(-1), ["2025-01-01", "2025-01-15", 1]);
  const before = generalRequests;
  await trigger.click();
  assert.ok(await button("febrero de 2025").isDisabled());
  assert.ok(await button("Año siguiente").isDisabled());
  await button("Año anterior").click();
  await button("febrero de 2024").click();
  await ready();
  assert.deepEqual(months.slice(-2), [["2024-02-01", "2024-02-29", 1], ["2024-02-01", "2024-02-29", 2]]);
  assert.match(await value.innerText(), /₡\s*330/);
  const points = page.locator(".dashboard-chart-point");
  assert.match(await points.last().innerText(), /22–29/);
  assert.match(await points.first().getAttribute("title"), /^₡\s*0$/);
  assert.match(await points.last().getAttribute("title"), /^₡\s*330$/);
  assert.equal(await page.locator('.dashboard-status a:has([data-status="Draft"]) strong').innerText(), "2");
  assert.equal(await page.locator(".dashboard-status > p").innerText(), "febrero de 2024");
  const accepted = page.locator('.dashboard-status a:has([data-status="Accepted"])');
  assert.equal(await accepted.locator("strong").innerText(), "3");
  assert.match(await accepted.getAttribute("href"), /from=2024-02-01&to=2024-02-29/);
  const requests = months.length;
  await button("USD").click();
  assert.match(await value.innerText(), /\$\s*55/);
  assert.match(await points.last().getAttribute("title"), /^\$\s*55$/);
  assert.equal(months.length, requests);
  await trigger.click();
  await page.keyboard.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  await trigger.click();
  await button("Mes actual").click();
  await ready();
  assert.match(await value.innerText(), /^\$\s*0$/);
  assert.match(await points.first().getAttribute("title"), /^\$\s*0$/);
  assert.deepEqual(months.at(-1), ["2025-01-01", "2025-01-15", 1]);
  assert.equal(generalRequests, before);
});

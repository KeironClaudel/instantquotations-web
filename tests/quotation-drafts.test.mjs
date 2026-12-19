import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

test("quotation recovery in the installed app shell", async (t) => {
  // Keep the test isolated from the configured API and the production build.
  process.env.VITE_API_BASE_URL = "/";
  const config = {
    logLevel: "error",
    build: { outDir: "node_modules/.tmp/draft-test" },
    preview: { host: "127.0.0.1", port: 4317 },
  };
  await build(config);

  const user = { userId: "one", companyId: "acme", fullName: "Tester", email: "test@example.com", role: "Owner" };
  const settings = { displayName: "Test", currencySymbol: "$", taxLabel: "Tax", taxPercentage: 13, proformPrefix: "P" };
  const quote = {
    id: "quote1", version: "2026-01-01T00:00:00Z", number: "P-45", status: "Draft", clientName: "Original",
    currency: "Dollars", issuedAtUtc: "2026-01-01T00:00:00Z", taxPercentage: 13, subtotal: 10, taxAmount: 1.3, total: 11.3,
    items: [{ id: "line1", description: "Example", quantity: 1, unitPrice: 10, sortOrder: 1, total: 10 }],
  };
  const writes = [];
  let fail = false;
  let disconnected = false;
  async function setOffline(offline) {
    // Playwright can leave service worker requests online. Disconnect the mock API too.
    disconnected = offline;
    await context.setOffline(offline);
  }
  const server = await preview({ ...config, plugins: [{
    name: "draft-test-api",
    configurePreviewServer(server) {
      server.middlewares.use("/api", async (req, res) => {
        if (disconnected) return res.destroy();
        const path = req.url.split("?")[0].toLowerCase();
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        if (req.method !== "GET") {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          writes.push({ method: req.method, body: JSON.parse(raw || "{}") });
          if (fail) res.statusCode = 409;
          return res.end(JSON.stringify({ ...quote, proformId: quote.id }));
        }
        const data = { "/auth/me": user, "/company-settings": settings, "/clients": [], "/proforms/quote1": quote };
        res.end(JSON.stringify(data[path] ?? []));
      });
    },
  }] });
  t.after(() => server.httpServer.close());
  const browser = await chromium.launch({ channel: process.env.TEST_BROWSER || "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ baseURL: server.resolvedUrls.local[0], locale: "es-CR", viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(6000);
  let page = await context.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  let client = page.locator("#new-quote-client-name");
  const state = (value) => page.locator('[data-draft-state="' + value + '"]').waitFor();
  const submit = () => page.locator("form button[type=submit]").first();
  const create = "/app/proforms/new";
  const edit = "/app/proforms/quote1/edit";

  await page.goto(create);
  await client.waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await setOffline(true);
  await client.fill("Private example");
  await page.locator('[id^="line-unit-price-"]').fill("12.");
  await state("saved");
  assert.equal(writes.length, 0);
  await setOffline(false);
  const snapshot = await page.evaluate(async () => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("instantquotations-drafts");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["keys", "drafts"]);
        const keys = tx.objectStore("keys").getAll();
        const records = tx.objectStore("drafts").getAll();
        tx.oncomplete = () => {
          resolve({
            extractable: keys.result[0].extractable,
            algorithm: keys.result[0].algorithm.name,
            encrypted: records.result[0].ciphertext instanceof ArrayBuffer,
            hasPlaintext: JSON.stringify(records.result).includes("Private example"),
          });
          db.close();
        };
      };
    });
  });
  assert.deepEqual(snapshot, { extractable: false, algorithm: "AES-GCM", encrypted: true, hasPlaintext: false });
  await page.close();
  page = await context.newPage();
  client = page.locator("#new-quote-client-name");
  await page.goto(create);
  await state("restored");
  assert.equal(await client.inputValue(), "Private example");
  assert.equal(await page.locator('[id^="line-unit-price-"]').inputValue(), "12.");

  user.userId = "two";
  await page.reload();
  assert.equal(await client.inputValue(), "");
  user.userId = "one";
  user.companyId = "other";
  await page.reload();
  assert.equal(await client.inputValue(), "");
  user.companyId = "acme";

  await page.goto(edit);
  assert.equal(await client.inputValue(), "Original");
  await client.fill("Changed");
  await page.locator(".quotation-editor-back").click();
  await page.waitForURL("**/proforms/quote1");
  await page.goto(edit);
  await state("restored");
  assert.equal(await client.inputValue(), "Changed");
  await page.goto("/app");
  const resume = page.getByRole("link", { name: /Retomar P-45/ });
  await resume.waitFor();
  await setOffline(true);
  await resume.click();
  await page.getByText(/Se abrió la copia local/).waitFor();
  await state("restored");
  assert.equal(await client.inputValue(), "Changed");
  await client.fill("Offline edit");
  await state("saved");
  await setOffline(false);
  fail = true;
  await submit().click();
  await page.getByText(/cambió mientras/).waitFor();
  await page.reload();
  await state("restored");
  quote.version = "2026-02-01T00:00:00Z";
  await page.reload();
  await state("stale");
  assert.equal(await submit().isDisabled(), true);
  assert.equal(writes.length, 1);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Descartar copia local" }).click();
  await state("clean");
  assert.equal(await client.inputValue(), "Original");
  await client.fill("Final");
  await state("saved");
  fail = false;
  await submit().click();
  await page.waitForURL("**/proforms/quote1");
  assert.equal(writes.at(-1).method, "PUT");
  assert.equal(writes.at(-1).body.version, quote.version);
  await page.goto(edit);
  assert.equal(await client.inputValue(), "Original");

  await page.goto(create);
  await state("restored");
  await page.locator('[id^="line-description-"]').fill("Item");
  await page.locator('[id^="line-unit-price-"]').fill("12.5");
  await submit().click();
  await page.waitForFunction(() => document.getElementById("new-quote-client-name")?.value === "");
  await page.reload();
  assert.equal(await client.inputValue(), "");
  assert.deepEqual(writes.map((entry) => entry.method), ["PUT", "PUT", "POST"]);

  const second = await context.newPage();
  await second.goto(create);
  await second.locator("#new-quote-client-name").waitFor();
  await client.fill("First tab");
  await state("saved");
  await second.fill("#new-quote-client-name", "Second tab");
  await second.locator('[data-draft-state="conflict"]').waitFor();
  await second.close();
  await page.reload();
  assert.equal(await client.inputValue(), "First tab");

  await page.locator('[id^="line-description-"]').fill("To queue");
  await page.locator('[id^="line-unit-price-"]').fill("4");
  await setOffline(true);
  await submit().click();
  await page.waitForFunction(() => document.getElementById("new-quote-client-name")?.value === "");
  await state("clean");
  assert.equal(writes.length, 3);
  await page.reload();
  await page.getByText(/Esperando conexión/).waitFor();
  assert.equal(await client.count(), 0);
  const replay = page.waitForResponse((res) => res.request().method() === "POST" && res.ok());
  await setOffline(false);
  await replay;
  await page.reload();
  assert.equal(await client.inputValue(), "");
  assert.equal(writes.length, 4);
  assert.equal(writes.at(-1).body.clientName, "First tab");

  await client.fill("Keep this");
  await page.locator('[id^="line-description-"]').fill("Pending");
  await page.locator('[id^="line-unit-price-"]').fill("5");
  await page.getByRole("button", { name: /agregar .*tem/i }).click();
  await submit().click();
  await page.getByText(/Completa la descripción/).waitFor();
  await state("saved");
  assert.equal(writes.length, 4);
  await page.reload();
  assert.equal(await client.inputValue(), "Keep this");
  assert.equal(await page.locator('[id^="line-description-"]').count(), 2);
});

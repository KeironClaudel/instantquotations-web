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
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const writes = [];
  let companyApproved = false;
  const reviewFile = { id: "case1", fileName: "1".repeat(32) + ".png", companyName: "Test", quoteNumber: "P-45",
    firstSeen: "2026-01-02", eligibleAt: "2026-01-09", sizeBytes: 1200, attempts: 0, status: "review" };
  let fail = false;
  let disconnected = false;
  let holdUpload;
  const progress = (stage) => page.locator('[role=progressbar][data-stage="' + stage + '"]');
  async function saveWithImages() {
    let release;
    holdUpload = new Promise(resolve => { release = resolve; });
    try {
      await submit().click();
      await progress("attaching").waitFor();
      assert.equal(await progress("attaching").getAttribute("aria-valuenow"), "90");
      assert.equal(await submit().isDisabled(), true);
      assert.equal(await progress("saved").count(), 0);
    } finally {
      release();
      holdUpload = undefined;
    }
  }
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
        if (path === "/company/attachments" && req.method === "GET") {
          const manager = ["Owner", "Admin"].includes(user.role);
          const totals = { count: 1, bytes: 1200, blocked: 0, kept: 0, pending: +companyApproved, waiting: +!companyApproved };
          const files = [{ ...reviewFile, canApprove: manager && !companyApproved, status: companyApproved ? "pending" : "review" }];
          return res.end(JSON.stringify({ page: 1, pageSize: 25, totals, canAuthorizeDeletion: manager, files }));
        }
        if (path === "/company/attachments/case1/preview") {
          res.setHeader("Content-Type", "image/png");
          return res.end(png);
        }
        if (path === "/admin/attachments") {
          const files = [{ ...reviewFile, canApprove: reviewFile.status === "review" }, { ...reviewFile, id: "case2", status: "blocked" },
            { ...reviewFile, id: "case3", status: "review", canApprove: false }];
          const totals = { count: 3, bytes: 3600, blocked: 1, kept: 0, pending: 0, waiting: 1 };
          totals[reviewFile.status === "review" ? "waiting" : reviewFile.status]++;
          return res.end(JSON.stringify({ page: 1, pageSize: 25, totals, files }));
        }
        if (req.method !== "GET") {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          const multipart = req.headers["content-type"]?.startsWith("multipart/form-data");
          writes.push({ method: req.method, path, body: multipart ? raw : JSON.parse(raw || "{}") });
          if (path === "/company/attachments/case1/approve" && ["Owner", "Admin"].includes(user.role)) {
            companyApproved = true;
            res.statusCode = 204;
            return res.end();
          }
          if (path.startsWith("/admin/attachments/")) {
            const { action } = writes.at(-1).body;
            if (action) reviewFile.status = { keep: "kept", reopen: "review", approve: "pending" }[action];
            res.statusCode = 204;
            return res.end();
          }
          if (multipart) await holdUpload;
          if (fail) res.statusCode = 409;
          return res.end(JSON.stringify({ ...quote, proformId: quote.id }));
        }
        if (path === "/proforms/quote1/attachments/photo1") {
          res.setHeader("Content-Type", "image/png");
          return res.end(png);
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

  // A new quote needs actual input. Empty rows, generated keys and defaults do not count.
  const localCount = () => page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open("instantquotations-drafts");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const count = db.transaction("drafts").objectStore("drafts").count();
      count.onsuccess = () => { db.close(); resolve(count.result); };
      count.onerror = () => reject(count.error);
    };
  }));
  await page.addLocatorHandler(page.locator(".pwa-notices").getByRole("button", { name: "Cerrar" }),
    async notice => notice.click());
  await page.goto("/app");
  await page.locator(".dashboard-heading a").click();
  await state("clean");
  await page.getByRole("link", { name: "Resumen", exact: true }).first().click();
  await page.locator(".dashboard-heading").waitFor();
  assert.equal(await localCount(), 0);
  await page.locator(".dashboard-heading a").click();
  await client.fill("    ");
  await page.getByRole("button", { name: /agregar .*tem/i }).click();
  await page.getByRole("button", { name: "Agregar sección" }).click();
  await page.locator("[data-attachment]").waitFor();
  await state("clean");
  assert.equal(await localCount(), 0);
  await page.locator("#new-quote-internal-notes").fill("Nota suelta");
  await state("saved");
  await page.reload();
  await state("restored");
  assert.equal(await page.locator("#new-quote-internal-notes").inputValue(), "Nota suelta");
  await page.locator("#new-quote-internal-notes").clear();
  await state("clean");
  assert.equal(await localCount(), 0);
  await page.locator("[data-attachment] input[type=text]").fill("Planos");
  await state("saved");
  await page.locator("[data-attachment] input[type=text]").clear();
  await state("clean");
  await page.locator('[data-attachment] input[type=file]').first().setInputFiles({
    name: "only.png", mimeType: "image/png", buffer: png,
  });
  await progress("ready").waitFor();
  await state("saved");
  await page.goto(edit);
  await client.fill("Changed on device");
  await state("saved");
  await page.goto("/app");
  const localDrafts = page.locator("section").filter({ hasText: "Borradores en este dispositivo" });
  const newCopy = localDrafts.getByRole("link", { name: /Retomar nueva/ });
  const editCopy = localDrafts.getByRole("link", { name: /Retomar P-45/ });
  await newCopy.waitFor();
  await editCopy.waitFor();
  const discardNew = localDrafts.getByRole("button", { name: "Descartar nueva cotización" });
  assert.equal(await discardNew.innerText(), "Descartar");
  const bounds = await discardNew.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
  page.once("dialog", dialog => dialog.dismiss());
  await discardNew.click();
  assert.equal(await localCount(), 2);
  page.once("dialog", dialog => dialog.accept());
  await discardNew.click();
  await newCopy.waitFor({ state: "hidden" });
  assert.equal(await localCount(), 1);
  assert.equal(await editCopy.count(), 1);
  page.once("dialog", dialog => dialog.accept());
  await localDrafts.getByRole("button", { name: "Descartar P-45" }).click();
  await localDrafts.waitFor({ state: "hidden" });
  assert.equal(await localCount(), 0);
  assert.equal(writes.length, 0);

  await page.goto(create);
  await client.waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await setOffline(true);
  await client.fill("Private example");
  await page.locator('[id^="line-unit-price-"]').fill("12.");
  await state("saved");
  assert.equal(writes.length, 0);
  await setOffline(false);
  const inspectDraft = () => page.evaluate(async () => {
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
            photos: records.result.flatMap(record => Object.values(record.photos ?? {}).map(photo => ({
              iv: Array.from(photo.iv), size: photo.bytes.size,
            }))),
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
  assert.deepEqual(await inspectDraft(), { photos: [], extractable: false, algorithm: "AES-GCM", encrypted: true, hasPlaintext: false });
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
  await page.getByRole("button", { name: "Quitar", exact: true }).last().click();
  await setOffline(true);
  const addSection = () => page.getByRole("button", { name: "Agregar sección" }).click();
  await addSection();
  const file = page.locator('[data-attachment] input[type=file]').first();
  await file.setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("<html>") });
  await page.getByText(/Imagen no válida/).waitFor();
  assert.equal(await progress("ready").count(), 0);
  // Pause the real browser operations to inspect each step even for a tiny PNG.
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    const encode = HTMLCanvasElement.prototype.toBlob;
    window.createImageBitmap = (...args) => new Promise(resolve => {
      window.resumeDecode = () => resolve(decode.apply(window, args));
    });
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.resumeEncode = () => encode.apply(this, args);
    };
  });
  await file.setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: png });
  await progress("analyzing").waitFor();
  await page.waitForFunction(() => !!window.resumeDecode);
  await page.evaluate(() => window.resumeDecode());
  await progress("compressing").waitFor();
  await page.waitForFunction(() => !!window.resumeEncode);
  await page.evaluate(() => window.resumeEncode());
  await progress("ready").waitFor();
  assert.equal(await progress("ready").getAttribute("aria-valuenow"), "100");
  await page.locator("[data-attachment] img").waitFor();
  await page.locator("[data-attachment] input[type=text]").fill("Instalación");
  await state("saved");
  const beforeCaption = await inspectDraft();
  assert.equal(beforeCaption.photos.length, 1);
  assert.ok(beforeCaption.photos[0].size > 0);
  await page.locator("[data-attachment] textarea").fill("Vista exterior");
  await state("saved");
  assert.deepEqual((await inspectDraft()).photos, beforeCaption.photos);
  await setOffline(false);
  await page.reload();
  await state("restored");
  await page.locator("[data-attachment] img").waitFor();
  await progress("ready").waitFor();
  await setOffline(true);
  await addSection();
  const sections = page.locator("[data-attachment]");
  const plans = sections.nth(1);
  await plans.locator("input[type=text]").fill("Planos");
  const resolution = plans.getByRole("checkbox", { name: /Mantener resolución original.*orientación/ });
  await resolution.waitFor();
  await plans.getByText(/horizontal si el plano es más ancho que alto/).waitFor();
  await resolution.check();
  await plans.getByText(/horizontal si el plano es más ancho que alto/).waitFor();
  const planFile = { name: "plan.png", mimeType: "image/png", buffer: png };
  await plans.locator("input[multiple]").setInputFiles([planFile, planFile]);
  await plans.locator("img").nth(1).waitFor();
  await plans.getByRole("button", { name: "Subir sección" }).click();
  await state("saved");
  await setOffline(false);
  await page.reload();
  await state("restored");
  assert.equal(await sections.count(), 2);
  assert.equal(await sections.first().locator("input[type=text]").inputValue(), "Planos");
  assert.equal(await sections.first().locator("img").count(), 2);
  assert.equal(await sections.first().getByRole("checkbox").isChecked(), true);
  assert.equal(await sections.nth(1).locator("img").count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  fail = true;
  await saveWithImages();
  await submit().waitFor();
  await page.locator("form button[type=submit]:enabled").first().waitFor();
  assert.equal(await progress("saved").count(), 0);
  assert.equal(await progress("attaching").count(), 0);
  await progress("ready").first().waitFor();
  fail = false;
  await saveWithImages();
  await state("clean");
  await progress("saved").waitFor();
  assert.equal(await progress("saved").getAttribute("aria-valuenow"), "100");
  assert.equal(writes.at(-1).path, "/proforms/with-attachments");
  assert.match(writes.at(-1).body, /Vista exterior/);
  assert.ok(writes.at(-1).body.includes("image/jpeg"));
  assert.ok(writes.at(-1).body.includes("image/png"));
  const entries = JSON.parse(writes.at(-1).body.split('name="payload"')[1].trim().split("\r\n")[0]).attachments;
  assert.equal(entries.length, 3);
  assert.equal(entries[0].sectionId, entries[1].sectionId);
  assert.notEqual(entries[1].sectionId, entries[2].sectionId);
  assert.deepEqual(entries.map(item => item.keepOriginalResolution), [true, true, false]);

  quote.attachments = [{ id: "photo1", title: "Foto privada", description: "Empresa", sizeBytes: png.length }];
  quote.canManageAttachments = false;
  quote.canAddAttachments = true;
  user.userId = "two";
  await page.goto("/app/proforms/quote1");
  await page.getByRole("tab", { name: /Adjuntos/ }).click();
  await page.locator("#quote-panel-attachments img").waitFor();
  await page.goto(edit);
  await page.getByText("Foto privada").waitFor();
  assert.equal(await page.locator("[data-attachment] input[type=file]").count(), 0);
  await addSection();
  await page.locator("[data-attachment] input[type=text]").fill("Foto de otro usuario");
  await page.locator("[data-attachment] input[type=file]").setInputFiles({ name: "test.png", mimeType: "image/png", buffer: png });
  await page.locator("[data-attachment] img").waitFor();
  await saveWithImages();
  await page.waitForURL("**/proforms/quote1");
  await progress("saved").waitFor();
  assert.match(writes.at(-1).body, /photo1/);
  assert.match(writes.at(-1).body, /Foto de otro usuario/);
  quote.canManageAttachments = true;
  await page.goto(edit);
  await page.reload();
  await page.locator("[data-attachment] input[type=text]").fill("Título nuevo");
  await submit().click();
  await page.waitForURL("**/proforms/quote1");
  assert.equal(writes.at(-1).path, "/proforms/quote1/with-attachments");
  assert.match(writes.at(-1).body, /photo1/);

  await page.goto("/app/admin/attachments");
  await page.waitForURL("**/app");
  const button = name => page.getByRole("button", { name, exact: true });
  for (const role of ["Employee", "Owner", "Admin"]) {
    const previousWrites = writes.length;
    companyApproved = false;
    user.role = role;
    await page.goto("/app/proforms/quote1");
    await button("Menú de cuenta").click();
    await page.getByRole("link", { name: "Archivos huérfanos" }).click();
    await page.waitForURL("**/app/attachments");
    await button("Ver imagen").click();
    const preview = page.getByRole("img", { name: reviewFile.fileName });
    await preview.waitFor();
    await preview.evaluate(image => image.decode());
    await button("Ocultar imagen").click();
    assert.equal(await preview.count(), 0);
    for (const action of ["Buscar archivos", "Conservar", "Reabrir"])
      assert.equal(await button(action).count(), 0);
    assert.equal(await page.getByText(/Podrás autorizar/).count(), 0);
    assert.equal(await page.locator("article").count(), 1);
    assert.equal(writes.length, previousWrites);
    const approve = button("Autorizar eliminación");
    assert.equal(await approve.count(), role === "Employee" ? 0 : 1);
    if (role !== "Employee") {
      page.once("dialog", d => d.dismiss());
      await approve.click();
      assert.equal(writes.length, previousWrites);
      page.once("dialog", d => d.accept());
      await approve.click();
      await page.getByText(/Eliminación autorizada. La tarea/).waitFor();
      assert.deepEqual(writes.at(-1), { method: "POST", path: "/company/attachments/case1/approve",
        body: { confirmId: "case1" } });
      assert.equal(await approve.count(), 0);
    }
  }
  user.isPlatformAdmin = true;
  await page.goto("/app/proforms/quote1");
  await button("Menú de cuenta").click();
  await page.getByRole("link", { name: "Archivos huérfanos" }).click();
  await button("Buscar archivos").click();
  await page.getByText(/Revisión completada/).waitFor();
  assert.equal(writes.at(-1).path, "/admin/attachments/scan");
  await page.getByText(/borrado está bloqueado/).waitFor();
  await page.getByText(/Podrás autorizar/).waitFor();
  assert.equal(await button("Autorizar eliminación").count(), 1);
  await button("Conservar").first().click();
  await button("Reabrir").click();
  const approve = button("Autorizar eliminación");
  page.once("dialog", d => d.dismiss());
  await approve.click();
  assert.equal(writes.at(-1).body.action, "reopen");
  page.once("dialog", d => d.accept());
  await approve.click();
  await page.getByText(/Eliminación autorizada. La tarea/).waitFor();
  assert.deepEqual(writes.at(-1).body, { action: "approve", confirmId: "case1" });
  assert.equal(await approve.count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

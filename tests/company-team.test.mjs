import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

test("owner and admin manage the team, only owner edits delivery and employee cannot edit settings", async t => {
  const configFile = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(configFile.rewrites.some(route => route.source === "/accept-invitation" && route.destination === "/index.html"));
  process.env.VITE_API_BASE_URL = "/";
  const config = { logLevel: "error", build: { outDir: "node_modules/.tmp/team-test" },
    preview: { host: "127.0.0.1", port: 4318 } };
  await build(config);
  const user = { userId: "owner", companyId: "company", fullName: "Owner", role: "Owner", email: "a@example.test" };
  const member = { id: "member", email: "member@example.test", fullName: "Ana", role: "Employee", isActive: true };
  const team = { members: [{ ...user, id: "owner", isActive: true }, member], invitations: [] };
  const writes = [];
  let anonymous = false;
  const server = await preview({ ...config, plugins: [{
    name: "test-team",
    configurePreviewServer(server) {
      server.middlewares.use("/api", async (req, res) => {
        const path = req.url.split("?")[0];
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        if (anonymous && path.startsWith("/auth/")) {
          res.statusCode = 401;
          return res.end("{}");
        }
        if (req.method === "GET") {
          const data = { "/auth/me": user, "/company/team": team, "/company-settings": {
            displayName: "Team", currencySymbol: "$", taxLabel: "IVA", taxPercentage: 13,
            proformPrefix: "Q", isResendEmailDeliveryConfigured: true } };
          return res.end(JSON.stringify(data[path] ?? []));
        }
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw || "{}");
        writes.push({ path, method: req.method, body });
        if (path === "/company/team/invitations") team.invitations.push({ ...body, id: "invite", expiresAtUtc: "2030-01-01" });
        if (path === "/company/team/members/member") Object.assign(member, body);
        if (req.method === "DELETE") team.invitations = [];
        res.statusCode = 204;
        res.end();
      });
    },
  }] });
  t.after(() => server.httpServer.close());
  const browser = await chromium.launch({ channel: process.env.TEST_BROWSER || "msedge", headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ baseURL: server.resolvedUrls.local[0], locale: "es-CR",
    viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const button = name => page.getByRole("button", { name, exact: true });
  await page.addLocatorHandler(page.locator(".pwa-notices").getByRole("button", { name: "Cerrar" }),
    async locator => locator.click());
  async function center(locator) {
    await locator.evaluate(element => element.scrollIntoView({ block: "center" }));
  }
  await page.goto("/app/settings");
  await page.getByRole("link", { name: "Usuarios y permisos" }).click();
  await page.getByLabel("Correo de invitación").fill("new@example.test");
  await button("Enviar invitación").click();
  await button("Reenviar").waitFor();
  assert.deepEqual(writes.at(-1).body, { email: "new@example.test", role: "Employee" });
  await center(button("Reenviar"));
  await button("Reenviar").click();
  await page.getByText(/Invitación reenviada/).waitFor();
  assert.equal(writes.at(-1).path, "/company/team/invitations/invite/resend");
  page.once("dialog", d => d.accept());
  await button("Cancelar invitación").click();
  await button("Reenviar").waitFor({ state: "hidden" });
  assert.equal(writes.at(-1).method, "DELETE");
  assert.equal(await button("Desactivar").count(), 1);
  page.once("dialog", d => d.accept());
  await page.getByLabel("Rol de Ana").selectOption("Admin");
  await page.getByText(/Rol actualizado/).waitFor();
  assert.deepEqual(writes.at(-1).body, { role: "Admin" });
  page.once("dialog", d => d.accept());
  await center(button("Desactivar"));
  await button("Desactivar").click();
  await button("Reactivar").click();
  await button("Desactivar").waitFor();
  assert.equal(member.isActive, true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  user.role = "Admin";
  user.userId = "admin";
  team.members.push({ ...user, fullName: "Eva", id: user.userId, isActive: true });
  await page.goto("/app/settings");
  await page.locator("#company-settings-display-name").waitFor();
  assert.equal(await page.locator("#company-settings-resend-api-key").count(), 0);
  await page.getByRole("link", { name: "Usuarios y permisos" }).click();
  await page.getByLabel("Rol de Ana").waitFor();
  assert.equal(await button("Desactivar").count(), 1);
  assert.equal(await page.getByLabel("Rol de Eva").count(), 0);
  await page.getByLabel("Correo de invitación").fill("another@example.test");
  await page.locator("#invite-role").selectOption("Admin");
  await button("Enviar invitación").click();
  await button("Reenviar").waitFor();
  assert.deepEqual(writes.at(-1).body, { email: "another@example.test", role: "Admin" });
  page.once("dialog", d => d.accept());
  await page.getByLabel("Rol de Ana").selectOption("Employee");
  await page.getByText(/Rol actualizado/).waitFor();
  assert.equal(member.role, "Employee");
  user.role = "Employee";
  await page.goto("/app/settings/team");
  await page.waitForURL("**/app");
  assert.equal(await page.getByRole("link", { name: "Configuración" }).count(), 0);
  anonymous = true;
  const token = "a".repeat(86);
  await page.goto("/accept-invitation#" + token);
  await page.locator("#invite-name").fill("Nueva persona");
  await page.locator("#invite-password").fill("ExamplePass9");
  await page.locator("#invite-confirm").fill("otherPass2");
  await button("Crear mi cuenta").click();
  await page.getByText(/Las contraseñas no coinciden/).waitFor();
  assert.equal(writes.some(write => write.path === "/public/team/accept"), false);
  await page.locator("#invite-confirm").fill("ExamplePass9");
  await button("Crear mi cuenta").click();
  await page.getByText(/Cuenta creada/).waitFor();
  assert.equal(writes.at(-1).path, "/public/team/accept");
  assert.deepEqual(writes.at(-1).body, { token, fullName: "Nueva persona", password: "ExamplePass9" });
  assert.equal(page.url().includes(token), false);
});

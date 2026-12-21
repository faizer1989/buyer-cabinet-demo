import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = process.env.QA_DEPENDENCY_ROOT
  ? createRequire(join(resolve(process.env.QA_DEPENDENCY_ROOT), "package.json"))
  : createRequire(import.meta.url);
const { chromium } = require("playwright");
const { default: AxeBuilder } = require("@axe-core/playwright");
const originalPdf = await readFile(join(root, "materials/invoice-demo.pdf"));
const snapshot = JSON.parse(await readFile(join(root, "materials/order.json"), "utf8"));
const output = join(root, ".qa");
await mkdir(output, { recursive: true });
const server = spawn(process.execPath, ["scripts/serve.mjs"], {
  cwd: root, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"],
});
let timer;
const origin = await Promise.race([
  new Promise((resolveUrl, reject) => {
    server.stdout.on("data", buffer => {
      const url = String(buffer).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (url) resolveUrl(url[0]);
    });
    server.once("error", reject);
    server.once("exit", code => reject(new Error("Server exited " + code)));
  }),
  new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Server timeout")), 5000); }),
]).finally(() => clearTimeout(timer));
let browser;
const normalize = value => value.replace(/\s+/g, " ").trim();
async function noOverflow(page) {
  const sizes = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  assert(sizes.document <= sizes.viewport + 1, JSON.stringify(sizes));
}
async function audit(page, name) {
  const scan = await new AxeBuilder({ page }).analyze();
  const blockers = scan.violations.filter(v => ["serious", "critical"].includes(v.impact));
  assert.deepEqual(blockers.map(v => [v.id, v.impact, v.nodes.map(n => n.target)]), []);
  console.log(name, "axe violations:", scan.violations.length);
}
const money = value => new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "RUB", maximumFractionDigits: 0, minimumFractionDigits: 0,
}).format(value / 100);
try {
  browser = await chromium.launch({ headless: true });
  for (const viewport of [{ name: "desktop", width: 1440, height: 1000 }, { name: "mobile", width: 390, height: 844 }]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.name === "mobile",
      hasTouch: viewport.name === "mobile",
      acceptDownloads: true,
    });
    await context.route("**/*", route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    page.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
    await page.goto(origin);
    await page.locator("#cabinet").waitFor({ state: "visible" });
    assert.equal(await page.locator("h1:visible").textContent(), "Заявка № 853933");
    assert.equal(normalize(await page.locator("#summary-value").textContent()), "131 786 ₽");
    assert.equal(await page.locator("#items-body tr").count(), 10);
    assert.equal(await page.locator("#items-body tr[data-status=matched]").count(), 9);
    assert.equal(await page.locator("#items-body tr[data-status=pending]").count(), 1);
    assert.equal(await page.locator("#payment-badge").textContent(), "Не оплачен");
    for (const item of snapshot.items) {
      const row = page.locator(`[data-item-id="${item.id}"]`);
      assert.equal(await row.locator(".requested-name").textContent(), item.clientName);
      if (item.status === "matched") {
        assert.equal(await row.locator(".supplier-name").textContent(), item.supplierName);
        assert.equal(await row.locator(".sku").textContent(), "Артикул " + item.supplierSku);
        assert.equal(normalize(await row.locator(".price-cell .cell-value").textContent()), normalize(money(item.unitPriceKopecks)));
        assert.equal(normalize(await row.locator(".total-cell .cell-value").textContent()), normalize(money(item.lineTotalKopecks)));
        assert.equal(await row.locator(".eta-cell .cell-value").textContent(), item.shippingEta);
      } else {
        assert.equal(await row.locator(".pending-badge").textContent(), "Ожидает подбора");
        assert.equal(await row.locator(".total-cell .unknown-value").textContent(), "—");
      }
      assert.equal(await row.locator(".quantity-cell .cell-value").textContent(), item.quantity + " " + item.unit);
    }
    await noOverflow(page);
    await page.screenshot({ path: join(output, viewport.name + ".png"), fullPage: true });
    await page.screenshot({ path: join(output, viewport.name + "-viewport.png") });
    await audit(page, viewport.name + " default");
    const downloadBox = await page.locator("#invoice-download").boundingBox();
    assert(downloadBox.y + downloadBox.height < viewport.height, "Invoice below fold");
    const tooSmall = await page.locator("button:visible,a:visible:not(.skip-link),select:visible")
      .evaluateAll(els => els.filter(e => e.offsetHeight < 44 || e.offsetWidth < 44).map(e => e.id || e.textContent));
    assert.deepEqual(tooSmall, []);
    await page.locator("#buyer").click();
    assert(await page.locator("#payer-heading").evaluate(e => document.activeElement === e));
    assert(await page.locator("#payer-data").innerText().then(t => t.includes(snapshot.payer.name)));
    assert.match(await page.locator("#summary-note").textContent(), /может измениться/);
    await page.locator("#jump-pending").focus();
    await page.keyboard.press("Enter");
    assert(await page.locator('[data-filter="pending"]').evaluate(e => document.activeElement === e));
    assert.equal(await page.locator("#items-body tr").count(), 1);
    await page.getByRole("button", { name: "Все 10" }).click();
    await page.getByRole("button", { name: "Подобраны 9" }).click();
    assert.equal(await page.locator("#items-body tr").count(), 9);
    await page.getByRole("button", { name: "Ожидают 1" }).click();
    assert.equal(await page.locator("#items-body tr").count(), 1);
    assert.equal(await page.locator("#items-body tr").getAttribute("data-item-id"), "10");
    assert.equal(normalize(await page.locator("#summary-value").textContent()), "131 786 ₽");
    await page.waitForTimeout(180);
    await page.screenshot({ path: join(output, viewport.name + "-pending.png"), fullPage: true });
    await page.getByRole("button", { name: "Все 10" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Скачать счёт, PDF" }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "invoice-demo.pdf");
    const downloaded = await readFile(await download.path());
    assert(downloaded.equals(originalPdf), "PDF bytes differ");

    const selector = page.getByLabel("Демонстрация статуса");
    await selector.selectOption("received");
    assert.equal(await page.locator("#summary-value").textContent(), "Пока нет суммы");
    assert.equal(await page.locator("#items-body tr[data-status=pending]").count(), 10);
    assert.equal(await page.locator("#invoice-download").isVisible(), false);
    await page.getByRole("button", { name: "Подобраны 0" }).click();
    assert.equal(await page.locator("#empty-filter").isVisible(), true);
    await page.keyboard.press("Tab");
    await page.getByRole("button", { name: "Показать все позиции" }).click();
    assert.equal(await page.locator("#items-body tr").count(), 10);
    assert.equal(await page.locator('#filters button[data-filter="all"]').evaluate(e => e === document.activeElement), true);

    await selector.selectOption("offer");
    assert.equal(await page.locator("#stage-badge").textContent(), "Предложение готово");
    assert.equal(normalize(await page.locator("#summary-value").textContent()), "131 786 ₽");
    await selector.selectOption("invoiced");
    await page.getByLabel("Демо-статус оплаты").selectOption("paid");
    assert.equal(await page.locator("#stage-badge").textContent(), "Счёт выставлен");
    assert.equal(await page.locator("#payment-badge").textContent(), "Оплачен");
    assert.match(await page.locator("#summary-note").textContent(), /в счёт не входит/);
    assert.match(await page.locator("#next-action").textContent(), /отгрузке/);
    await noOverflow(page);
    await page.screenshot({ path: join(output, viewport.name + "-invoiced-paid.png"), fullPage: true });
    await audit(page, viewport.name + " invoiced");
    await selector.selectOption("matching");
    assert.equal(await page.locator("#payment-badge").textContent(), "Не оплачен");
    await selector.focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#jump-pending").evaluate(e => e === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#invoice-download").evaluate(e => e === document.activeElement), true);
    assert.deepEqual(errors, []);
    console.log(viewport.name, "data, filters, state transitions, PDF, layout, keyboard, console PASS");
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 320, height: 760 }, hasTouch: true });
  const page = await context.newPage();
  const unexpected = [];
  page.on("pageerror", e => unexpected.push(String(e)));
  page.on("console", e => { if (e.type() === "error") unexpected.push(e.text()); });
  let rejectOnce = true;
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.endsWith("/materials/order.json") && rejectOnce) {
      rejectOnce = false;
      // A handled data integrity failure, followed by genuine reload and recovery.
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    return route.continue();
  });
  await page.goto(origin);
  await page.getByRole("heading", { name: "Не удалось загрузить заявку" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "Попробовать снова" }).click();
  await page.locator("#cabinet").waitFor({ state: "visible" });
  await noOverflow(page);
  await page.screenshot({ path: join(output, "narrow-mobile.png"), fullPage: true });
  assert.deepEqual(unexpected, []);
  console.log("320px error recovery, layout, console PASS");
  await context.close();
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
  await once(server, "exit").catch(() => {});
}

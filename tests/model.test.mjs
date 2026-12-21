import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DEFAULT_STAGE, STAGES, makeView, formatMoney, selectItems, validateOrder } from "../src/model.js";

const order = JSON.parse(await readFile(new URL("../materials/order.json", import.meta.url), "utf8"));
const expectedTotals = [1630400, 2896000, 492000, 455000, 588000, 371000, 152000, 4870000, 1724200, null];

test("The supplied data remains consistent, including all per-line amounts", () => {
  assert.equal(validateOrder(order), order);
  assert.equal(order.number, "853933");
  assert.deepEqual(order.items.map(item => item.lineTotalKopecks), expectedTotals);
  assert.deepEqual(order.items.map(item => item.quantity), [8, 32, 12, 10, 6, 14, 8, 10, 2, 4]);
  assert.equal(order.payer.name, "ООО Учебный покупатель");
  assert.equal(order.payer.inn, "0000000000");
  assert.equal(order.payer.kpp, "000000000");
  assert.equal(order.invoice.number, "DEMO-853933");
  assert.equal(order.items.at(-1).supplierName, null);
  assert.equal(order.items.at(-1).lineTotalKopecks, null);
  assert.equal(order.items.at(-1).shippingEta, null);
});

test("Default state has nine quotes, one pending item and exact derived subtotal", () => {
  const view = makeView(order);
  assert.equal(view.stageId, DEFAULT_STAGE);
  assert.equal(view.matchedCount, 9);
  assert.equal(view.pendingCount, 1);
  assert.equal(view.totalCount, 10);
  assert.equal(view.subtotal, 13_178_600);
  assert.equal(view.payment.title, "Не оплачен");
  assert.equal(view.canDownload, true);
  assert.equal(view.demo, false);
  assert.equal(formatMoney(view.subtotal).replace(/\s/g, " "), "131 786 ₽");
  assert.equal(formatMoney(null), "—");
  assert.equal(formatMoney(12345).replace(/\s/g, " "), "123,45 ₽");
});

test("Early stage hides unavailable quotes and invoice, preserving source data", () => {
  const view = makeView(order, "received");
  assert.equal(view.items.length, 10);
  assert.equal(view.matchedCount, 0);
  assert.equal(view.pendingCount, 10);
  assert.equal(view.canDownload, false);
  assert.equal(view.payment.title, "Не оплачен");
  assert(view.items.every(item => item.supplierName === null && item.unitPriceKopecks === null));
  assert.equal(order.items[0].unitPriceKopecks, 203800);
});

test("Later stages do not invent the pending product or recalculate its price as zero", () => {
  for (const id of ["offer", "invoiced"]) {
    const view = makeView(order, id);
    assert.equal(view.items.at(-1).status, "pending");
    assert.equal(view.items.at(-1).lineTotalKopecks, null);
    assert.equal(view.subtotal, 13_178_600);
    assert.equal(view.demo, true);
    assert.equal(view.canDownload, true);
    assert.equal(view.payment.title, "Не оплачен");
  }
});

test("Payment status is independent of the processing stage in the invoiced demo", () => {
  const paid = makeView(order, "invoiced", "paid");
  assert.equal(paid.stageId, "invoiced");
  assert.equal(paid.payment.title, "Оплачен");
  assert.equal(paid.subtotal, order.totalKopecks);
  assert.equal(paid.paymentCanChange, true);
  assert.equal(makeView(order, "matching").paymentCanChange, false);
  assert.equal(STAGES.length, 4);
  assert.match(paid.nextAction, /отгрузке/);
});

test("Filter controls isolate matched and outstanding items without affecting totals", () => {
  const view = makeView(order);
  assert.equal(selectItems(view.items, "matched").length, 9);
  assert.equal(selectItems(view.items, "pending")[0].id, 10);
  assert.equal(selectItems(view.items, "all").length, 10);
  assert.equal(makeView(order).subtotal, view.subtotal);
  assert.throws(() => makeView(order, "fake"), /Неизвестное/);
});

test("Incorrect price or subtotal data is rejected rather than silently displayed", () => {
  const bad = structuredClone(order);
  bad.items[0].lineTotalKopecks++;
  assert.throws(() => validateOrder(bad), /цена/);
  bad.items[0].lineTotalKopecks--;
  bad.totalKopecks--;
  assert.throws(() => validateOrder(bad), /Итог/);
});

test("Pending lines may affect an estimate, but never the amount already paid", () => {
  assert.match(makeView(order).summaryNote, /измениться/);
  for (const payment of ["unpaid", "paid"]) {
    const view = makeView(order, "invoiced", payment);
    assert.match(view.summaryNote, /в счёт не входит/);
    assert.doesNotMatch(view.summaryNote, /измениться/);
  }
});

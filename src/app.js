import {
  DEFAULT_STAGE, DEFAULT_PAYMENT, STAGES, formatMoney,
  validateOrder, makeView, selectItems,
} from "./model.js";

const $ = id => document.getElementById(id);
const state = { stage: DEFAULT_STAGE, payment: DEFAULT_PAYMENT, filter: "all", order: null };

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
function setText(id, value) {
  $(id).textContent = value;
}
function progressMarkup(view) {
  return STAGES.map((step, index) => {
    const status = index < view.stageIndex ? "done" : index === view.stageIndex ? "current" : "future";
    const li = element("li", `step step-${status}`);
    if (status === "current") li.setAttribute("aria-current", "step");
    const mark = element("span", "step-mark", status === "done" ? "" : String(index + 1));
    mark.setAttribute("aria-hidden", "true");
    if (status === "done") {
      mark.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="m5 12 4 4L19 6" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>';
    }
    const detail = element("div", "step-detail");
    detail.append(element("span", "step-label", step.label),
      element("span", "step-short", step.shortLabel),
      element("span", "step-status", status === "done" ? "Завершено" : status === "current" ? "Текущий этап" : "Далее"));
    li.append(mark, detail);
    return li;
  });
}
function cell(value, cls, label, isUnknown = false) {
  const td = element("td", cls);
  td.dataset.label = label;
  if (isUnknown) {
    td.append(element("span", "unknown-value", "—"), element("span", "visually-hidden", "Ожидается уточнение"));
  } else {
    td.append(element("span", "cell-value", value));
  }
  return td;
}
function itemRow(item) {
  const isPending = item.status === "pending";
  const row = element("tr", isPending ? "pending-row" : "");
  row.dataset.itemId = item.id;
  row.dataset.status = item.status;
  const product = element("td", "product-cell");
  const requested = element("p", "requested-name", item.clientName);
  product.append(element("span", "row-number", String(item.id).padStart(2, "0")),
    element("span", "product-caption", "В заявке"), requested);
  const offer = element("td", "offer-cell");
  offer.append(element("span", "product-caption", "Предложение поставщика"));
  if (isPending) {
    const badge = element("span", "pending-badge");
    badge.append(element("span", "pending-dot"), element("span", "", "Ожидает подбора"));
    offer.append(badge, element("p", "pending-help", "Уточняем товар, цену и срок."));
  } else {
    offer.append(element("p", "supplier-name", item.supplierName));
    if (item.supplierSku) offer.append(element("span", "sku", "Артикул " + item.supplierSku));
  }
  row.append(product, offer,
    cell(`${item.quantity} ${item.unit}`, "quantity-cell", "Количество"),
    cell(formatMoney(item.unitPriceKopecks), "price-cell", "Цена за ед.", isPending),
    cell(formatMoney(item.lineTotalKopecks), "total-cell", "Сумма", isPending),
    cell(item.shippingEta || "", "eta-cell", "Срок отгрузки", isPending || !item.shippingEta));
  return row;
}
function renderItems(view) {
  const visible = selectItems(view.items, state.filter);
  $("items-body").replaceChildren(...visible.map(itemRow));
  $("empty-filter").hidden = visible.length !== 0;
  setText("count-all", view.totalCount);
  setText("count-matched", view.matchedCount);
  setText("count-pending", view.pendingCount);
  setText("rows-caption", `Показано ${visible.length} из ${view.totalCount} позиций`);
  setText("filter-result", `Показано ${visible.length} из ${view.totalCount} позиций`);
  for (const button of $("filters").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === state.filter));
  }
}
function renderPayer(order) {
  const payer = order.payer;
  const wrapper = element("div", "payer-details");
  wrapper.append(element("strong", "payer-company", payer.name));
  const facts = element("dl", "payer-facts");
  for (const [key, value] of [
    ["ИНН", payer.inn], ["КПП", payer.kpp], ["Адрес", payer.address], ["Email", payer.email],
  ]) {
    const fact = element("div", "payer-fact");
    fact.append(element("dt", "", key), element("dd", "", value));
    facts.append(fact);
  }
  wrapper.append(facts);
  $("payer-data").replaceChildren(wrapper);
}
function render() {
  const view = makeView(state.order, state.stage, state.payment);
  $("stage-select").value = state.stage;
  $("payment-select").value = state.payment;
  $("payment-demo").hidden = !view.paymentCanChange;
  setText("stage-badge", view.stage.label);
  setText("status-detail", view.statusDetail);
  setText("next-action", view.nextAction);
  $("steps").replaceChildren(...progressMarkup(view));
  setText("summary-value", view.matchedCount ? formatMoney(view.subtotal) : "Пока нет суммы");
  setText("summary-note", view.summaryNote);
  const waiting = selectItems(view.items, "pending");
  $("pending-note").hidden = !waiting.length || !view.matchedCount;
  setText("pending-summary", waiting.length === 1
    ? "Уточняем цену на " + waiting[0].clientName.replace(/^./, c => c.toLowerCase())
    : "Уточняем цены на остальные товары");
  $("payment-badge").className = "payment-badge payment-" + view.payment.tone;
  setText("payment-badge", view.payment.title);
  $("payment-badge").title = view.payment.description;
  $("invoice-download").hidden = !view.canDownload;
  $("invoice-unavailable").hidden = view.canDownload;
  setText("invoice-number", view.canDownload ? "№ " + state.order.invoice.number : "пока не готов");
  setText("state-announcement", `${view.stage.label}. ${view.statusDetail} ${view.payment.title}.`);
  renderItems(view);
}
async function load() {
  $("loading").hidden = false;
  $("cabinet").hidden = true;
  $("error").hidden = true;
  try {
    const response = await fetch(new URL("../materials/order.json", import.meta.url), { cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить данные");
    state.order = validateOrder(await response.json());
    state.stage = DEFAULT_STAGE;
    state.payment = state.order.paymentStatus;
    state.filter = "all";
    $("stage-select").replaceChildren(...STAGES.map(step => {
      const option = element("option", "", step.label);
      option.value = step.id;
      return option;
    }));
    setText("request-number", `Заявка № ${state.order.number}`);
    setText("buyer-overview", state.order.payer.name);
    setText("footer-number", state.order.number);
    document.title = `Заявка № ${state.order.number} · Кабинет покупателя`;
    renderPayer(state.order);
    const invoiceLink = $("invoice-download");
    // Relative to the site root, preserving the original material under GitHub Pages subpaths.
    invoiceLink.href = new URL("../materials/" + state.order.invoice.filename, import.meta.url).href;
    invoiceLink.download = state.order.invoice.filename;
    render();
    $("cabinet").hidden = false;
    $("buyer").hidden = false;
  } catch (error) {
    $("error").hidden = false;
    console.warn("Данные заявки недоступны", error);
  } finally {
    $("loading").hidden = true;
  }
}
$("stage-select").addEventListener("change", event => {
  state.stage = event.target.value;
  state.payment = state.order.paymentStatus;
  state.filter = "all";
  render();
});
$("payment-select").addEventListener("change", event => {
  state.payment = event.target.value;
  render();
});
$("filters").addEventListener("click", event => {
  const filter = event.target.closest("button[data-filter]");
  if (!filter || !state.order) return;
  state.filter = filter.dataset.filter;
  renderItems(makeView(state.order, state.stage, state.payment));
});
$("jump-pending").addEventListener("click", () => {
  state.filter = "pending";
  renderItems(makeView(state.order, state.stage, state.payment));
  $("filters").querySelector('[data-filter="pending"]').focus({ preventScroll: true });
  $("items-heading").scrollIntoView({ block: "start" });
});
$("show-all").addEventListener("click", () => {
  state.filter = "all";
  renderItems(makeView(state.order, state.stage, state.payment));
  $("filters").querySelector('[data-filter="all"]').focus();
});
$("invoice-download").addEventListener("click", () => {
  setText("download-announcement", "Начинается загрузка учебного счёта PDF.");
});
$("retry").addEventListener("click", load);
load();

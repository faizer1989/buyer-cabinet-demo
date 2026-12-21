/** All money is kept in integer kopecks, including derived subtotal values. */
export const DEFAULT_STAGE = "matching";
export const DEFAULT_PAYMENT = "unpaid";

export const STAGES = [
  { id: "received", label: "Заявка принята", shortLabel: "Принята", description: "Заявка получена, готовимся к подбору." },
  { id: "matching", label: "Подбираем товары", shortLabel: "Подбор", description: "Проверяем наличие, стоимость и сроки." },
  { id: "offer", label: "Предложение готово", shortLabel: "Готово", description: "Подобранные позиции готовы к проверке." },
  { id: "invoiced", label: "Счёт выставлен", shortLabel: "Счёт", description: "Счёт на подобранные позиции подготовлен." },
];

export const PAYMENT = {
  unpaid: { title: "Не оплачен", description: "Оплата не поступала.", tone: "neutral" },
  paid: { title: "Оплачен", description: "В демосценарии оплата подобранных позиций подтверждена.", tone: "positive" },
};

const formatter = new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "RUB", maximumFractionDigits: 0, minimumFractionDigits: 0,
});
const preciseFormatter = new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "RUB", maximumFractionDigits: 2, minimumFractionDigits: 2,
});

export function formatMoney(kopecks) {
  if (!Number.isInteger(kopecks)) return "—";
  return (kopecks % 100 === 0 ? formatter : preciseFormatter).format(kopecks / 100);
}

export function validateOrder(order) {
  if (typeof order.number !== "string" || !Array.isArray(order.items) || order.items.length === 0 ||
      !order.payer?.isFictional || !order.invoice?.isTraining || order.currency !== "RUB" ||
      !PAYMENT[order.paymentStatus]) {
    throw new Error("Некорректные данные заявки");
  }
  const ids = new Set();
  let total = 0;
  let matched = 0;
  for (const item of order.items) {
    if (ids.has(item.id) || typeof item.clientName !== "string" ||
        !Number.isInteger(item.quantity) || item.quantity <= 0 || typeof item.unit !== "string") {
      throw new Error("Некорректная товарная позиция");
    }
    ids.add(item.id);
    if (item.status === "matched") {
      if (!item.supplierName || !Number.isInteger(item.unitPriceKopecks) ||
          item.unitPriceKopecks < 0 || item.lineTotalKopecks !== item.quantity * item.unitPriceKopecks) {
        throw new Error("Некорректная цена позиции");
      }
      matched++;
      total += item.lineTotalKopecks;
    } else if (item.status !== "pending" || item.lineTotalKopecks !== null ||
      item.unitPriceKopecks !== null || item.supplierName !== null) {
      throw new Error("Некорректное состояние подбора");
    }
  }
  if (total !== order.totalKopecks || matched !== order.processedCount ||
      order.items.length !== order.totalCount) {
    throw new Error("Итог заявки не совпадает с позициями");
  }
  return order;
}

export function makeView(order, stageId = DEFAULT_STAGE, paymentId = order.paymentStatus) {
  const stageIndex = STAGES.findIndex(({ id }) => id === stageId);
  if (stageIndex < 0 || !PAYMENT[paymentId]) throw new Error("Неизвестное состояние");
  const received = stageId === "received";
  const invoiced = stageId === "invoiced";
  const items = received ? order.items.map(item => ({
    ...item, status: "pending", supplierName: null, supplierSku: null,
    unitPriceKopecks: null, lineTotalKopecks: null, shippingEta: null,
  })) : order.items;
  const matched = items.filter(({ status }) => status === "matched");
  const pending = items.length - matched.length;
  const subtotal = matched.reduce((sum, item) => sum + item.lineTotalKopecks, 0);
  let statusDetail;
  let nextAction;
  if (received) {
    statusDetail = `Получили заявку на ${items.length} позиций`;
    nextAction = "Скоро начнём подбор товаров. Пока от вас ничего не требуется.";
  } else if (stageId === "matching") {
    statusDetail = `Подобрано ${matched.length} из ${items.length} позиций`;
    nextAction = "Можно сверить товары и сроки. Подтверждать заявку пока не нужно.";
  } else if (stageId === "offer") {
    statusDetail = `Предложение на ${matched.length} позиций готово`;
    nextAction = "Проверьте товары и сроки отгрузки. После согласования мы выставим счёт.";
  } else {
    statusDetail = `Счёт выставлен на ${matched.length} позиций`;
    nextAction = paymentId === "paid"
      ? "Оплата подтверждена. Готовим оплаченные товары к отгрузке."
      : "Скачайте счёт для проверки. После оплаты начнётся подготовка к отгрузке.";
  }
  let summaryNote = "Цены и сроки уточняются.";
  if (matched.length) {
    if (!pending) summaryNote = "Все позиции учтены.";
    else if (invoiced) summaryNote = pending === 1
      ? `За ${matched.length} позиций. Товар без цены в счёт не входит.`
      : `В счёте только подобранные позиции (${matched.length} из ${items.length}).`;
    else summaryNote = "Сумма за подобранные товары. Итог ещё может измениться.";
  }
  return {
    summaryNote,
    stageId, stageIndex, stage: STAGES[stageIndex], items, subtotal,
    matchedCount: matched.length, pendingCount: pending, totalCount: items.length,
    demo: stageId !== DEFAULT_STAGE || paymentId !== order.paymentStatus,
    canDownload: !received,
    paymentCanChange: invoiced,
    payment: PAYMENT[invoiced ? paymentId : order.paymentStatus],
    statusDetail, nextAction,
  };
}

export function selectItems(items, filterId) {
  if (filterId === "all") return items;
  if (!["matched", "pending"].includes(filterId)) throw new Error("Неизвестный фильтр");
  return items.filter(item => item.status === filterId);
}

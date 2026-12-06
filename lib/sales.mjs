import { discountedSaleRows } from "./discountedSales.mjs";

export function normalizeName(value = "") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

export function getDeliveryStatus(order) {
  const bex = order?.bex || {};
  const text = normalizeName([bex.currentStatusName, bex.stateName,
    bex.shipmentState, bex.shipmentDetails?.stateName,
    bex.shipmentDetails?.shipmentState].filter(Boolean).join(" "));
  if (bex.cancelledAt || ["cancelled", "returned"].includes(order?.status) ||
      /storn|vracen|vracena|vratiti|returned|cancelled|neispor|nije ispor|nije dostav|not delivered|undelivered|delivery failed/.test(text)) return false;
  return ["delivered", "cod_paid"].includes(order?.status) || bex.codPaid === true ||
    /isplacena otkupnina|dostavljeno|isporucena|isporuceno|delivered/.test(text) ||
    /^5(?:\D|$)/.test(String(bex.shipmentState || bex.shipmentDetails?.shipmentState || "").trim());
}

export function localDate(value) {
  if (!value) return "";
  // Bex date-only values are calendar dates, not UTC timestamps.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2000) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Belgrade", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"].map(key => parts.find(p => p.type === key).value).join("-");
}

export function deliveryDate(order) {
  return localDate(order?.bex?.deliveryDate || order?.bex?.shipmentDetails?.deliveryDate ||
    order?.bex?.salesDeliveredAt ||
    (getDeliveryStatus({ bex: { currentStatusName: order?.bex?.currentStatusName } }) &&
      !normalizeName(order?.bex?.currentStatusName).includes("isplacena") &&
      !order?.bex?.codPaid && order?.status !== "cod_paid"
      ? order?.bex?.currentStatusAt : null));
}

export function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function excelDate(value) {
  if (!validDate(value)) throw new Error("Unesi ispravan datum isporuke.");
  return Math.round((Date.parse(`${value}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);
}

export function money(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function salesCatalog(catalog) {
  // The five Grbava variants are a partner sale at a 1,500 RSD unit cost.
  // Repair the original template's zero placeholders; respect later nonzero prices.
  const variants = new Set(["grbava zuta", "grbava neutral", "grbava plava", "grbava pink", "grbava red head"]);
  return catalog.map(item => variants.has(normalizeName(item.name)) && item.cost === 0
    ? { ...item, cost: 1500 } : { ...item });
}

export function unitCostFormula(product = 'INDIRECT("B"&ROW())') {
  const names = "ProizvodiTabela[Proizvod]";
  const costs = "ProizvodiTabela[Nabavna / kom.]";
  // A missing price or ambiguous name stays blank, rather than inventing a
  // zero cost and inflating profit. Explicit numeric zero remains a valid cost.
  return `IFERROR(IF(OR(${product}="",COUNTIF(${names},${product})<>1,COUNTIFS(${names},${product},${costs},"")>0),"",INDEX(${costs},MATCH(${product},${names},0))),"")`;
}

export function isOneOffId(value) {
  return typeof value === "string" && /^[a-f\d]{24}:\d+(?::round)?:once$/i.test(value);
}

export function oneOffCost(price, mode, value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return money(mode === "profit" ? price - number : number);
}

export function saleAtCatalogPrices(record, catalog) {
  const rows = record.rows.map(row => {
    const matches = catalog.filter(item => item.name === row.name);
    const source = row.oneOff === true ? row.cost : matches.length === 1 ? matches[0].cost : null;
    const cost = typeof source === "number" && Number.isFinite(source) && source >= 0 ? money(source) : null;
    return { ...row, cost, revenue: money(row.price * row.quantity),
      profit: cost === null ? null : money((row.price - cost) * row.quantity) };
  });
  return { ...record, rows, revenue: money(rows.reduce((sum, row) => sum + row.revenue, 0)),
    profit: rows.some(row => row.profit === null) ? null : money(rows.reduce((sum, row) => sum + row.profit, 0)) };
}

export function proposeRows(order, catalog, mappings = {}) {
  return (order.products || []).map((product, index) => {
    const key = String(product.productId || product.name);
    const mapped = mappings[key];
    const match = catalog.find(item => item.name === mapped) ||
      catalog.find(item => normalizeName(item.name) === normalizeName(product.name));
    return { index, productKey: key, originalName: product.name || "Nepoznat proizvod",
      name: match?.name || "", cost: match?.cost ?? "", oneOff: false,
      quantity: product.quantity, price: product.price };
  });
}

export function prepareSale(order, input, catalog) {
  if (!getDeliveryStatus(order)) throw new Error("Porudžbina nije isporučena ili je vraćena/stornirana.");
  if (!validDate(input.date)) throw new Error("Unesi ispravan datum isporuke; datum poručivanja se ne koristi.");
  if (!order.products?.length || input.products?.length !== order.products.length) {
    throw new Error("Proizvodi porudžbine se ne poklapaju sa pregledom. Osveži stranicu.");
  }
  let rows = order.products.map((product, index) => {
    const choice = input.products[index];
    const oneOff = choice?.oneOff === true;
    if (oneOff && (typeof product.name !== "string" || !product.name.trim())) {
      throw new Error("Nedostaje naziv jednokratnog proizvoda u porudžbini.");
    }
    if (!oneOff && !catalog.some(item => item.name === choice?.name)) {
      throw new Error(`Poveži proizvod „${product.name}” sa nazivom iz Excela.`);
    }
    const cost = choice.cost;
    if (typeof cost !== "number" || !Number.isFinite(cost) || cost < 0) {
      throw new Error(`Unesi nabavnu cenu za „${product.name}”.`);
    }
    if (!Number.isInteger(product.quantity) || product.quantity <= 0 ||
        typeof product.price !== "number" || !Number.isFinite(product.price) || product.price < 0) {
      throw new Error(`Neispravna količina ili cena za „${product.name}”.`);
    }
    if (Math.abs(product.price - money(product.price)) > 0.000001) {
      throw new Error(`Cena za „${product.name}” ima više od dve decimale. Proveri cenu u porudžbini.`);
    }
    return { id: `${order._id}:${index}${oneOff ? ":once" : ""}`, date: input.date,
      name: oneOff ? product.name.trim() : choice.name, ...(oneOff ? { oneOff: true } : {}),
      cost: money(cost), price: money(product.price), quantity: product.quantity,
      revenue: money(product.price * product.quantity),
      profit: money((product.price - money(cost)) * product.quantity) };
  });
  if (order.pricingVersion === 2) rows = discountedSaleRows(order, rows);
  const total = money(rows.reduce((sum, row) => sum + row.revenue, 0));
  if (typeof order.total !== "number" || Math.abs(total - order.total) > 0.01) {
    throw new Error("Zbir proizvoda se ne poklapa sa ukupnim iznosom robe. Proveri porudžbinu pre prenosa.");
  }
  return { _id: String(order._id), date: input.date, rows, revenue: total,
    profit: money(rows.reduce((sum, row) => sum + row.profit, 0)),
    shipmentId: String(order.bex?.trackingValue || order.bexTrackingValue ||
      order.bex?.shipmentId || order.bexShipmentId || ""),
    preparedAt: new Date(), confirmedAt: null };
}

export function clipboardText(rows) {
  const text = value => String(value).replace(/[\t\r\n]/g, " ").replace(/^[=+@-]/, "'$&");
  // ROW() makes these formulas work at any destination row, including the
  // template's first two rows where formulas are missing. Dates are numbers.
  return rows.map(row => [excelDate(row.date), text(row.name), row.quantity,
    row.oneOff === true ? row.cost : "=" + unitCostFormula(), row.price, '=INDIRECT("C"&ROW())*INDIRECT("E"&ROW())',
    '=IF(INDIRECT("D"&ROW())="","",INDIRECT("F"&ROW())-INDIRECT("C"&ROW())*INDIRECT("D"&ROW()))', text(row.id)].join("\t")).join("\n");
}

export function summarizeSales(records, month) {
  const days = new Map();
  for (const record of records.filter(r => r.confirmedAt && r.date.startsWith(month))) {
    const day = days.get(record.date) || { date: record.date, orders: 0, quantity: 0, revenue: 0, profit: 0 };
    day.orders += 1;
    day.quantity += record.rows.reduce((sum, row) => sum + row.quantity, 0);
    day.revenue = money(day.revenue + record.revenue);
    day.profit = day.profit === null || record.profit === null ? null : money(day.profit + record.profit);
    days.set(record.date, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

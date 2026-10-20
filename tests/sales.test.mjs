import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { clipboardText, deliveryDate, excelDate, getDeliveryStatus, localDate,
  isOneOffId, oneOffCost, prepareSale, proposeRows, saleAtCatalogPrices, salesCatalog, summarizeSales, unitCostFormula, validDate } from "../lib/sales.mjs";
import { appendSales, exportWorkbook, readWorkbook, SALES_HEADERS, workbookCatalog } from "../lib/salesWorkbook.mjs";

const catalog = [{ name: "PF Vobler Žuti", cost: 580 }, { name: "Drugi", cost: null }];
const order = { _id: "aabbccddeeff001122334455", createdAt: "2026-10-12T17:20:04Z",
  status: "pending", total: 1290, products: [{ productId: "p1", name: "PF Vobler Žuti", price: 1290, quantity: 1 }],
  bex: { currentStatusName: "Evidentirano", shipmentState: "5-isporucena | delivered",
    deliveryDate: "2026-10-14T00:00:00Z", collectionAmount: 1770, deliveryFee: 480, trackingValue: "272204238" } };
const input = { date: "2026-10-14", products: [{ name: "PF Vobler Žuti", cost: 580 }] };
const sample = () => prepareSale(order, input, catalog);

test("screenshot: state 5 is delivered despite recorded history, uses delivery date and product revenue", () => {
  assert.equal(getDeliveryStatus(order), true);
  assert.equal(deliveryDate(order), "2026-10-14");
  const record = sample();
  assert.equal(record.revenue, 1290);
  assert.equal(record.profit, 710);
  assert.equal(record.rows[0].id, `${order._id}:0`);
});

test("returned/cancelled/failed deliveries override a stale delivered status", () => {
  for (const text of ["Vraćena pošiljaocu", "Stornirano", "Neisporučena", "Nije isporučena", "Returned"]) {
    assert.equal(getDeliveryStatus({ ...order, status: "delivered", bex: { currentStatusName: text } }), false, text);
  }
  assert.equal(getDeliveryStatus({ ...order, status: "returned" }), false);
  assert.equal(getDeliveryStatus({ ...order, bex: { shipmentState: "15" } }), false);
});

test("payout without delivery date needs manual date, never uses order/payout date", () => {
  const paid = { ...order, status: "cod_paid", bex: { codPaid: true, codPaidAt: "2026-10-20", currentStatusAt: "2026-10-20" } };
  assert.equal(getDeliveryStatus(paid), true);
  assert.equal(deliveryDate(paid), "");
  assert.equal(deliveryDate({ ...paid, bex: { ...paid.bex, salesDeliveredAt: "2026-10-14" } }), "2026-10-14");
});

test("stale recorded history timestamp never becomes delivery date for state 5", () => {
  const legacy = { ...order, bex: { ...order.bex, deliveryDate: null, currentStatusAt: "2026-10-12" } };
  assert.equal(getDeliveryStatus(legacy), true);
  assert.equal(deliveryDate(legacy), "");
});

test("Belgrade calendar dates across midnight, leap days and invalid dates", () => {
  assert.equal(localDate("2026-10-13T22:30:00Z"), "2026-10-14");
  assert.equal(localDate("2026-01-01T23:30:00Z"), "2026-01-02");
  assert.equal(localDate("2026-10-14"), "2026-10-14");
  assert.equal(localDate("0001-01-01T00:00:00Z"), "");
  for (const value of ["2026-02-30", "2026-99-99", "", null, "14.10.2026"]) assert.equal(validDate(value), false);
  assert.equal(validDate("2028-02-29"), true);
  assert.equal(excelDate("2026-10-14"), 46309);
});

test("unmatched product and missing cost block preparation; explicit zero is accepted", () => {
  assert.throws(() => prepareSale(order, { ...input, products: [{ name: "Missing", cost: 0 }] }, catalog), /Poveži/);
  for (const cost of ["", null, undefined, -1, NaN, Infinity]) {
    assert.throws(() => prepareSale(order, { ...input, products: [{ name: catalog[0].name, cost }] }, catalog), /nabavnu/);
  }
  assert.equal(prepareSale(order, { ...input, products: [{ name: catalog[0].name, cost: 0 }] }, catalog).profit, 1290);
});

test("server prices and quantities are authoritative; mismatched totals block export", () => {
  const record = prepareSale(order, { ...input, products: [{ ...input.products[0], price: 1, quantity: 9 }] }, catalog);
  assert.equal(record.revenue, 1290);
  assert.throws(() => prepareSale({ ...order, total: 1770 }, input, catalog), /Zbir/);
  assert.throws(() => prepareSale({ ...order, products: [{ ...order.products[0], quantity: -1 }] }, input, catalog), /količina/);
  assert.throws(() => prepareSale({ ...order, products: [{ ...order.products[0], price: 1290.125 }] }, input, catalog), /decimale/);
});

test("matches accents and stored product mappings, missing prices stay missing", () => {
  assert.equal(proposeRows({ products: [{ name: " pf vobler zuti " }] }, catalog)[0].name, catalog[0].name);
  assert.equal(proposeRows({ products: [{ productId: "p", name: "Other title" }] }, catalog, { p: "Drugi" })[0].cost, "");
});

test("multiple lines preserve quantity, price and cost snapshots across catalog changes", () => {
  const multi = { ...order, total: 2780, products: [...order.products, { name: "Drugi", price: 745, quantity: 2 }] };
  const record = prepareSale(multi, { ...input, products: [...input.products, { name: "Drugi", cost: 300 }] }, catalog);
  assert.equal(record.revenue, 2780); assert.equal(record.profit, 1600);
  const changed = catalog.map(item => ({ ...item, cost: 1000 }));
  assert.equal(record.rows[0].cost, 580); assert.equal(changed[0].cost, 1000);
  assert.notEqual(record.rows[0].id, record.rows[1].id);
});

test("clipboard has eight columns, numeric date, dynamic formulas and stable ID", () => {
  const cells = clipboardText(sample().rows).split("\t");
  assert.equal(cells.length, 8); assert.equal(cells[0], String(excelDate("2026-10-14")));
  assert.match(cells[5], /ROW\(\)/); assert.match(cells[6], /INDIRECT/);
  assert.equal(cells[3], "=" + unitCostFormula());
  assert.equal(cells[4], "1290");
  assert.match(cells[3], /ProizvodiTabela\[Nabavna \/ kom\.\]/);
  assert.equal(cells[7], `${order._id}:0`);
  const injected = clipboardText([{ ...sample().rows[0], name: '=HYPERLINK("bad")\tbad' }]);
  assert.match(injected.split("\t")[1], /^'/);
  assert.equal(injected.split("\t").length, 8);
});

test("monthly daily totals use confirmed sales only and delivery month", () => {
  const a = { ...sample(), confirmedAt: new Date() };
  const b = { ...a, date: "2026-11-01" };
  assert.deepEqual(summarizeSales([a, sample(), b], "2026-10"), [{ date: "2026-10-14", orders: 1, quantity: 1, revenue: 1290, profit: 710 }]);
});

function template() {
  const workbook = new ExcelJS.Workbook();
  const products = workbook.addWorksheet("Proizvodi");
  products.addTable({ name: "ProizvodiTabela", ref: "A7", headerRow: true,
    columns: [{ name: "Proizvod" }, { name: "Nabavna / kom." }],
    rows: catalog.map(item => [item.name, item.cost]) });
  const sales = workbook.addWorksheet("Prodaja");
  sales.addTable({ name: "ProdajaTabela", ref: "A7", headerRow: true,
    columns: SALES_HEADERS.slice(0, 7).map(name => ({ name })), rows: [[null, null, null, null, null, null, null]] });
  const month = workbook.addWorksheet("Mesečni pregled");
  month.getCell("C8").value = { formula: 'SUMIFS(Prodaja!$F$8:$F$2007,Prodaja!$B$8:$B$2007,A8)' };
  return workbook;
}

test("workbook catalog never treats missing acquisition cost as zero", () => {
  assert.deepEqual(workbookCatalog(template()), catalog);
});

test("append repairs first row formulas, expands table, preserves existing entries, adds daily sheet", async () => {
  const workbook = template();
  const sales = workbook.getWorksheet("Prodaja");
  sales.getCell("A8").value = excelDate("2026-10-13");
  sales.getCell("B8").value = "Drugi"; sales.getCell("C8").value = 2;
  sales.getCell("D8").value = 200; sales.getCell("E8").value = 400;
  assert.deepEqual(appendSales(workbook, sample().rows), { added: 1, skipped: 0, linked: 2 });
  assert.equal(sales.getCell("B8").value, "Drugi");
  assert.equal(sales.getCell("B9").value, catalog[0].name);
  assert.match(sales.getCell("F8").formula, /C8\*E8/);
  assert.equal(sales.getCell("G9").value.result, 710);
  assert.match(workbook.getWorksheet("Mesečni pregled").getCell("C8").formula, /ProdajaTabela\[Prihod/);
  assert.match(workbook.getWorksheet("Dnevni pregled (uvoz)").getCell("A8").formula, /EOMONTH/);
  assert.match(workbook.getWorksheet("Dnevni pregled (uvoz)").getCell("B8").formula, /SUMIF/);
  const roundTrip = await readWorkbook(await workbook.xlsx.writeBuffer());
  assert.deepEqual(appendSales(roundTrip, sample().rows), { added: 0, skipped: 1, linked: 2 });
  assert.equal(roundTrip.getWorksheet("Prodaja").getCell("G9").value.result, 710);
});

test("append beyond the original 2000-row limit expands both table and summary references", async () => {
  const workbook = template();
  workbook.getWorksheet("Prodaja").getCell("B2007").value = "Drugi";
  appendSales(workbook, sample().rows);
  const loaded = await readWorkbook(await workbook.xlsx.writeBuffer());
  assert.equal(loaded.getWorksheet("Prodaja").getCell("B2008").value, catalog[0].name);
  assert.equal(loaded.getWorksheet("Prodaja").getTable("ProdajaTabela").table.tableRef, "A7:H2008");
});

test("append rejects occupied ID column and products absent from target workbook", () => {
  const workbook = template(); workbook.getWorksheet("Prodaja").getCell("H7").value = "Existing data";
  assert.throws(() => appendSales(workbook, sample().rows), /Kolona H/);
  assert.throws(() => appendSales(template(), [{ ...sample().rows[0], name: "Unknown" }]), /ne postoji/);
});

test("standalone xlsx download contains correct cached revenue/profit and stable ID", async () => {
  const workbook = await readWorkbook(await exportWorkbook(sample().rows));
  const sales = workbook.getWorksheet("Prodaja za prenos");
  assert.equal(sales.getCell("F2").value.result, 1290);
  assert.equal(sales.getCell("G2").value.result, 710);
  assert.equal(sales.getCell("H2").value, `${order._id}:0`);
  assert.ok(workbook.getWorksheet("Proizvodi").getTable("ProizvodiTabela"));
  assert.match(sales.getCell("D2").formula, /ProizvodiTabela/);
});

test("Grbava original zero placeholders become 1500, preserving other costs and later nonzero edits", () => {
  const source = ["Grbava Žuta", "Grbava Neutral", "Grbava Plava", "Grbava Pink", "Grbava Red Head"].map(name => ({ name, cost: 0 }));
  assert.ok(salesCatalog(source).every(item => item.cost === 1500));
  assert.equal(source[0].cost, 0);
  assert.equal(salesCatalog([{ name: "Grbava Žuta", cost: 1600 }])[0].cost, 1600);
  assert.equal(salesCatalog([{ name: "Drugi", cost: 0 }])[0].cost, 0);
});

test("catalog correction reprices existing history without changing price, quantity, IDs, or stored audit snapshot", () => {
  const stored = { ...sample(), rows: [{ ...sample().rows[0], name: "Grbava Žuta", cost: 0, price: 1500, revenue: 1500, profit: 1500 }], confirmedAt: new Date() };
  const corrected = saleAtCatalogPrices(stored, [{ name: "Grbava Žuta", cost: 1500 }]);
  assert.equal(corrected.rows[0].cost, 1500); assert.equal(corrected.profit, 0);
  assert.equal(corrected.revenue, 1500); assert.equal(corrected.rows[0].price, 1500);
  assert.equal(corrected.rows[0].id, stored.rows[0].id);
  assert.equal(stored.rows[0].cost, 0);
  const later = saleAtCatalogPrices(stored, [{ name: "Grbava Žuta", cost: 1600 }]);
  assert.equal(later.profit, -100);
});

test("missing catalog cost cannot inflate historical daily profit; revenue remains visible", () => {
  const priced = saleAtCatalogPrices({ ...sample(), confirmedAt: new Date() }, [{ name: catalog[0].name, cost: null }]);
  assert.equal(priced.profit, null); assert.equal(priced.revenue, 1290);
  assert.equal(summarizeSales([priced], "2026-10")[0].profit, null);
});

test("linking already pasted Grbava corrects cost/profit and retains every sale field without duplicating", async () => {
  const workbook = template(), products = workbook.getWorksheet("Proizvodi"), sales = workbook.getWorksheet("Prodaja");
  products.getCell("A8").value = "Grbava Žuta"; products.getCell("B8").value = 1500;
  const row = { ...sample().rows[0], name: "Grbava Žuta", price: 1500, cost: 0, revenue: 1500, profit: 1500 };
  sales.getRow(8).values = [excelDate(row.date), row.name, 1, 0, 1500, 1500, 1500, row.id];
  assert.deepEqual(appendSales(workbook, []), { added: 0, skipped: 0, linked: 1 });
  assert.equal(sales.getCell("D8").result, 1500); assert.equal(sales.getCell("G8").result, 0);
  assert.equal(sales.getCell("E8").value, 1500); assert.equal(sales.getCell("H8").value, row.id);
  assert.equal(sales.getCell("A8").value, excelDate(row.date)); assert.equal(sales.getCell("C8").value, 1);
  const loaded = await readWorkbook(await workbook.xlsx.writeBuffer());
  assert.deepEqual(appendSales(loaded, [row]), { added: 0, skipped: 1, linked: 1 });
  assert.equal(loaded.getWorksheet("Prodaja").getCell("G8").result, 0);
});

test("blank row cost formulas do not push later imports below the preallocated 2000 rows", () => {
  const workbook = template(); appendSales(workbook, sample().rows);
  appendSales(workbook, [{ ...sample().rows[0], id: "different-order:0" }]);
  const sales = workbook.getWorksheet("Prodaja");
  assert.equal(sales.getCell("H9").value, "different-order:0");
  assert.equal(sales.getCell("B2008").value, null);
});

test("missing lookup costs remain blank while explicit zero and unknown product guards are present", () => {
  const workbook = template();
  const sales = workbook.getWorksheet("Prodaja");
  sales.getRow(8).values = [excelDate("2026-10-14"), "Drugi", 1, 0, 1500, 1500, 1500];
  appendSales(workbook, []);
  assert.equal(sales.getCell("D8").result, ""); assert.equal(sales.getCell("G8").result, "");
  assert.equal(sales.getCell("F8").value.result, 1500);
  assert.match(unitCostFormula(), /COUNTIF\(/); assert.match(unitCostFormula(), /COUNTIFS\(/);
});

test("the five pasted screenshot orders retain 15100 revenue and correct profit from 8900 to 7400", () => {
  const prices = [
    { name: "PF Vobler Žuti", cost: 580 }, { name: "PF Vobler Neutral", cost: 580 },
    { name: "PF Vobler Rozi", cost: 580 }, { name: "Grbava Žuta", cost: 1500 },
    { name: "Vrljava Neutral", cost: 400 },
  ];
  const lines = [ [[0, 2]], [[1, 1]], [[0, 1], [1, 1], [3, 1], [2, 1]],
    [[0, 1], [2, 1], [4, 1]], [[0, 1], [1, 1]] ];
  const records = lines.map((products, index) => ({ _id: String(index), date: "2026-09-09", confirmedAt: new Date(),
    rows: products.map(([item, quantity], line) => ({ id: `${index}:${line}`, date: "2026-09-09",
      name: prices[item].name, price: item === 3 ? 1500 : item === 4 ? 700 : 1290,
      cost: item === 3 ? 0 : prices[item].cost, quantity })) }));
  const corrected = records.map(record => saleAtCatalogPrices(record, prices));
  const day = summarizeSales(corrected, "2026-09")[0];
  assert.equal(day.revenue, 15100); assert.equal(day.profit, 7400);
  assert.equal(corrected.flatMap(record => record.rows).length, 11);
  assert.equal(corrected[2].rows[2].profit, 0);
});

function mixedOneOff() {
  const mixed = { ...order, total: 1930, products: [...order.products,
    { productId: "once", name: "Robinson Gepard Spinner srebrni", price: 320, quantity: 2 }] };
  return prepareSale(mixed, { ...input, products: [...input.products,
    { oneOff: true, name: "Spoofed client title", cost: 300 }] }, catalog);
}

test("mixed catalog and uncatalogued sale can be prepared without inventing product names or prices", () => {
  const record = mixedOneOff();
  assert.equal(record.revenue, 1930); assert.equal(record.profit, 750);
  const row = record.rows[1];
  assert.equal(row.name, "Robinson Gepard Spinner srebrni");
  assert.equal(row.quantity, 2); assert.equal(row.price, 320); assert.equal(row.cost, 300);
  assert.equal(row.profit, 40); assert.equal(row.oneOff, true);
  assert.equal(isOneOffId(row.id), true); assert.equal(isOneOffId(record.rows[0].id), false);
  assert.deepEqual(catalog, [{ name: "PF Vobler Žuti", cost: 580 }, { name: "Drugi", cost: null }]);
});

test("one-off profit input is per unit and blank input is never silently treated as a free product", () => {
  assert.equal(oneOffCost(320, "profit", "20"), 300);
  assert.equal(oneOffCost(320, "cost", "300"), 300);
  assert.equal(oneOffCost(320, "profit", "0"), 320);
  assert.equal(oneOffCost(320, "profit", "-20"), 340);
  assert.equal(oneOffCost(320, "cost", "0"), 0);
  for (const value of ["", null, undefined, "nonsense", Infinity]) assert.equal(oneOffCost(320, "profit", value), "");
  const single = { ...order, total: 320, products: [{ name: "Only once", price: 320, quantity: 1 }] };
  for (const cost of [null, undefined, "", -1, Infinity]) {
    assert.throws(() => prepareSale(single, { ...input, products: [{ oneOff: true, cost }] }, catalog), /nabavnu/);
  }
});

test("one-off history retains its cost if the catalog changes or later adds the same product", () => {
  const record = mixedOneOff();
  const later = saleAtCatalogPrices(record, [...catalog, { name: record.rows[1].name, cost: 10 }]);
  assert.equal(later.rows[1].cost, 300); assert.equal(later.rows[1].profit, 40);
  const missing = saleAtCatalogPrices(record, []);
  assert.equal(missing.rows[1].cost, 300); assert.equal(missing.rows[1].profit, 40);
});

test("clipboard mixes linked catalog costs and fixed one-off costs in the same eight-column paste", () => {
  const lines = clipboardText(mixedOneOff().rows).split("\n").map(line => line.split("\t"));
  assert.equal(lines.length, 2); assert.ok(lines.every(line => line.length === 8));
  assert.match(lines[0][3], /^=IFERROR/); assert.equal(lines[1][3], "300");
  assert.equal(lines[1][1], "Robinson Gepard Spinner srebrni"); assert.equal(lines[1][4], "320");
  assert.match(lines[1][7], /:once$/);
});

test("one-off xlsx export and later price linking preserve manual prices and avoid duplicates", async () => {
  const record = mixedOneOff();
  const workbook = template();
  assert.equal(appendSales(workbook, record.rows).added, 2);
  let sales = workbook.getWorksheet("Prodaja");
  assert.equal(sales.getCell("D9").value, 300); assert.equal(sales.getCell("G9").result, 40);
  assert.equal(workbookCatalog(workbook).length, 2);
  const monthly = workbook.getWorksheet("Mesečni pregled");
  assert.match(monthly.getCell("D101").formula, /SUMIFS\(ProdajaTabela\[Profit/);
  assert.match(monthly.getCell("D103").formula, /\*:once/);
  const loaded = await readWorkbook(await workbook.xlsx.writeBuffer());
  assert.equal(appendSales(loaded, record.rows).added, 0);
  sales = loaded.getWorksheet("Prodaja");
  assert.equal(sales.getCell("D9").value, 300); assert.equal(sales.getCell("G9").result, 40);
  assert.match(sales.getCell("D8").formula, /ProizvodiTabela/);
  assert.equal(sales.getCell("H9").value, record.rows[1].id);
});

test("a standalone one-off-only xlsx does not require a permanent catalog entry", async () => {
  const row = mixedOneOff().rows[1];
  const workbook = await readWorkbook(await exportWorkbook([row]));
  const sheet = workbook.getWorksheet("Prodaja za prenos");
  assert.equal(sheet.getCell("D2").value, 300); assert.equal(sheet.getCell("G2").result, 40);
  assert.equal(sheet.getCell("H2").value, row.id);
});

test("confirmed mixed sales include one-off quantities, revenue and profit in day/month totals", () => {
  const record = { ...mixedOneOff(), confirmedAt: new Date() };
  assert.deepEqual(summarizeSales([record], "2026-10"), [{ date: "2026-10-14", orders: 1, quantity: 3, revenue: 1930, profit: 750 }]);
});

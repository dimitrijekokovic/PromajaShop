import ExcelJS from "exceljs";
import { excelDate, isOneOffId, money, salesCatalog, unitCostFormula } from "./sales.mjs";

export async function readWorkbook(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  return workbook;
}

export function workbookCatalog(workbook) {
  const sheet = workbook.getWorksheet("Proizvodi");
  if (!sheet || sheet.getCell("A7").text !== "Proizvod") {
    throw new Error("Očekujem karticu Proizvodi sa zaglavljem u redu 7, kao u poslatoj tabeli.");
  }
  const catalog = [];
  for (let row = 8; row <= sheet.rowCount; row++) {
    const name = sheet.getCell(row, 1).text.trim();
    if (!name) continue;
    if (catalog.some(item => item.name === name)) throw new Error(`Dupliran proizvod u Excelu: ${name}`);
    const cell = sheet.getCell(row, 2);
    const raw = cell.value;
    const cost = typeof raw === "number" ? raw : cell.result;
    catalog.push({ name, cost: typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : null });
  }
  if (!catalog.length) throw new Error("Excel nema proizvode.");
  return catalog;
}

export const SALES_HEADERS = ["Datum", "Proizvod", "Količina", "Nabavna / kom.",
  "Prodajna / kom.", "Prihod (RSD)", "Profit (RSD)", "ID stavke"];

function writeRow(sheet, rowNumber, item) {
  const row = sheet.getRow(rowNumber);
  [excelDate(item.date), item.name, item.quantity,
    item.oneOff ? item.cost : { formula: unitCostFormula(`B${rowNumber}`), result: item.cost ?? "" }, item.price,
    { formula: `C${rowNumber}*E${rowNumber}`, result: item.revenue },
    { formula: `IF(D${rowNumber}="","",F${rowNumber}-C${rowNumber}*D${rowNumber})`, result: item.profit ?? "" }, item.id]
    .forEach((value, index) => { row.getCell(index + 1).value = value; });
  row.getCell(1).numFmt = "dd.mm.yyyy";
  for (let column = 4; column <= 7; column++) row.getCell(column).numFmt = '#,##0.00';
}

export function appendSales(workbook, rows) {
  const sheet = workbook.getWorksheet("Prodaja");
  const table = sheet?.getTable("ProdajaTabela");
  if (!sheet || !table || SALES_HEADERS.slice(0, 7).some((header, i) => sheet.getCell(7, i + 1).text !== header)) {
    throw new Error("Ne odgovara struktura kartice Prodaja / ProdajaTabela (zaglavlje A7:G7).");
  }
  if (sheet.getCell("H7").value && sheet.getCell("H7").text !== "ID stavke") {
    throw new Error("Kolona H je zauzeta. Oslobodi je za ID stavke pre dopune.");
  }
  const originalProducts = workbookCatalog(workbook);
  const products = salesCatalog(originalProducts);
  // Update the known zero placeholders in older copies of the supplied file.
  const productSheet = workbook.getWorksheet("Proizvodi");
  for (let i = 8; i <= productSheet.rowCount; i++) {
    const name = productSheet.getCell(i, 1).text.trim();
    const corrected = products.find(item => item.name === name);
    const original = originalProducts.find(item => item.name === name);
    if (corrected && original && corrected.cost !== original.cost) productSheet.getCell(i, 2).value = corrected.cost;
  }
  if (!productSheet.getTable("ProizvodiTabela")) throw new Error("Nedostaje tabela ProizvodiTabela u kartici Proizvodi.");
  for (const row of rows) {
    if (row.oneOff && (!isOneOffId(row.id) || !Number.isFinite(row.cost) || row.cost < 0)) {
      throw new Error(`Proveri ručnu nabavnu cenu za „${row.name}”.`);
    }
    if (!row.oneOff && !products.some(item => item.name === row.name)) {
      throw new Error(`Proizvod „${row.name}” ne postoji u ovoj verziji Excela. Preuzmi najnoviju verziju.`);
    }
  }
  const seen = new Set();
  const manualCosts = new Map();
  let last = 7;
  for (let i = 8; i <= sheet.rowCount; i++) {
    if (sheet.getCell(i, 8).text) seen.add(sheet.getCell(i, 8).text);
    if (isOneOffId(sheet.getCell(i, 8).text)) {
      const cell = sheet.getCell(i, 4);
      const cost = typeof cell.value === "number" ? cell.value : cell.result;
      manualCosts.set(sheet.getCell(i, 8).text, typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : null);
    }
    if ([1, 2, 3, 5, 8].some(c => sheet.getCell(i, c).value !== null) ||
        (sheet.getCell(i, 4).value !== null && !sheet.getCell(i, 4).formula)) last = i;
  }
  const added = rows.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id); return true;
  });
  // ExcelJS table.commit rewrites the cached table body. Extend its metadata
  // before writing cells, keeping every existing value and formula intact.
  const body = Array.from({ length: Math.max(last + added.length - 7, 2000) }, (_, index) =>
    Array.from({ length: 8 }, (_, column) => sheet.getCell(index + 8, column + 1).value));
  workbook.getWorksheet("Prodaja").removeTable("ProdajaTabela");
  sheet.addTable({ name: "ProdajaTabela", ref: "A7", headerRow: true,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: SALES_HEADERS.map(name => ({ name, filterButton: true })), rows: body });
  added.forEach((item, index) => {
    writeRow(sheet, last + 1 + index, item);
    if (item.oneOff) manualCosts.set(item.id, item.cost);
  });
  // The supplied file stores its product check/dropdown in an Excel x14
  // extension. ExcelJS reads an incomplete rule; restore it as standard OOXML.
  for (const formatting of sheet.conditionalFormattings) {
    for (const rule of formatting.rules) {
      if (rule.type === "expression" && !rule.formulae?.length) {
        if (formatting.ref !== "B8:B2007") throw new Error("Excel sadrži nepodržano uslovno formatiranje.");
        rule.formulae = ['AND(B8<>"",COUNTIF(INDIRECT("Proizvodi!$A$8:$A$99"),B8)=0)'];
        rule.style = { fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDE5E5" } } };
        delete rule.x14Id;
      }
      if (rule.type === "expression" && /^B8:B\d+$/.test(formatting.ref) &&
          rule.formulae?.some(formula => formula.includes("COUNTIF") && formula.includes("Proizvodi"))) {
        rule.formulae = ['AND(B8<>"",RIGHT($H8,5)<>":once",COUNTIF(INDIRECT("ProizvodiTabela[Proizvod]"),B8)=0)'];
        formatting.ref = `B8:B${Math.max(last + added.length, 2007)}`;
      }
    }
  }
  sheet.dataValidations.add(`B8:B${Math.max(last + added.length, 2007)}`, {
    type: "list", allowBlank: true, showErrorMessage: false, formulae: ['INDIRECT("ProizvodiTabela[Proizvod]")'],
  });
  let linked = 0;
  // Convert existing rows too: a catalog correction must change profit without
  // adding another sale, changing sale prices, dates, quantities or row IDs.
  for (let i = 8; i <= Math.max(last + added.length, 2007); i++) {
    const name = sheet.getCell(i, 2).text;
    const id = sheet.getCell(i, 8).text;
    const oneOff = isOneOffId(id);
    const product = products.find(item => item.name === name);
    const cost = oneOff ? manualCosts.get(id) : product?.cost;
    const quantityCell = sheet.getCell(i, 3).value;
    const priceCell = sheet.getCell(i, 5).value;
    const quantity = typeof quantityCell === "number" ? quantityCell : sheet.getCell(i, 3).result;
    const price = typeof priceCell === "number" ? priceCell : sheet.getCell(i, 5).result;
    const revenue = sheet.getCell(i, 1).value && name && typeof quantity === "number" && typeof price === "number"
      ? money(quantity * price) : "";
    sheet.getCell(i, 4).value = oneOff ? cost ?? null : { formula: unitCostFormula(`B${i}`), result: cost ?? "" };
    sheet.getCell(i, 6).value = { formula: `IF(OR(A${i}="",B${i}="",C${i}="",E${i}=""),"",C${i}*E${i})`, result: revenue };
    sheet.getCell(i, 7).value = { formula: `IF(OR(F${i}="",D${i}=""),"",F${i}-C${i}*D${i})`,
      result: revenue !== "" && typeof cost === "number" ? money(revenue - quantity * cost) : "" };
    if (name) linked++;
    sheet.getCell(i, 1).numFmt = "dd.mm.yyyy";
  }
  sheet.getCell("A4").value = "Redovna roba: nabavna cena iz Proizvodi. Jednokratna roba: ručna nabavna cena, bez dodavanja u cenovnik.";
  sheet.getCell("A5").value = "Promena nabavne cene u Proizvodi menja i profit starih prodaja. Prodajna cena ostaje ona po kojoj je roba prodata.";
  // Existing summaries and stock formulas must also include row 2008 onward.
  const columns = { A: "Datum", B: "Proizvod", C: "Količina", F: "Prihod (RSD)", G: "Profit (RSD)" };
  workbook.eachSheet(other => {
    if (other.name === "Prodaja") return;
    other.eachRow(row => row.eachCell(cell => {
      if (!cell.formula) return;
      const formula = cell.formula.replace(/(?:'Prodaja'|Prodaja)!\$([ABCFG])\$8:\$\1\$2007/g,
        (_, column) => `ProdajaTabela[${columns[column]}]`);
      if (formula !== cell.formula) cell.value = { formula };
    }));
  });
  // The original monthly totals only sum the catalog's product rows. Count
  // every sale directly so uncatalogued, one-off items are included as well.
  const monthly = workbook.getWorksheet("Mesečni pregled");
  if (monthly) {
    const monthCriteria = 'ProdajaTabela[Datum],">="&$B$4,ProdajaTabela[Datum],"<"&EDATE($B$4,1)';
    ["Količina", "Prihod (RSD)", "Profit (RSD)"].forEach((column, index) => {
      monthly.getCell(101, index + 2).value = { formula: `SUMIFS(ProdajaTabela[${column}],${monthCriteria})` };
    });
    if (!monthly.getCell("A101").value) monthly.getCell("A101").value = "UKUPNO";
    monthly.getCell("D4").value = { formula: "D101" };
    if (!monthly.getCell("A103").value || monthly.getCell("A103").text === "Od toga jednokratne prodaje") {
      monthly.getCell("A103").value = "Od toga jednokratne prodaje";
      ["Količina", "Prihod (RSD)", "Profit (RSD)"].forEach((column, index) => {
        monthly.getCell(103, index + 2).value = { formula: `SUMIFS(ProdajaTabela[${column}],${monthCriteria},ProdajaTabela[ID stavke],"*:once")` };
      });
    }
  }
  const dailyName = "Dnevni pregled (uvoz)";
  let daily = workbook.getWorksheet(dailyName);
  if (!daily) daily = workbook.addWorksheet(dailyName);
  daily.getCell("A1").value = "Dnevni pregled prodaje";
  daily.getCell("A2").value = "Mesec se bira u kartici Mesečni pregled, B4. Obračun uključuje i ručno upisane prodaje.";
  daily.getCell("A3").value = "Mesec:";
  if (workbook.getWorksheet("Mesečni pregled")) daily.getCell("B3").value = { formula: "'Mesečni pregled'!B4" };
  else if (!daily.getCell("B3").value) daily.getCell("B3").value = excelDate(
    (rows[0]?.date || new Date().toISOString().slice(0, 10)).slice(0, 7) + "-01");
  daily.getCell("B3").numFmt = "mmmm yyyy";
  ["Datum", "Prihod (RSD)", "Profit (RSD)", "Komadi"].forEach((name, index) => { daily.getCell(7, index + 1).value = name; });
  for (let i = 8; i <= 38; i++) {
    daily.getCell(i, 1).value = { formula: `IF(${i - 8}<DAY(EOMONTH($B$3,0)),$B$3+${i - 8},"")` };
    daily.getCell(i, 1).numFmt = "dd.mm.yyyy";
    daily.getCell(i, 2).value = { formula: `IF(A${i}="","",SUMIF(ProdajaTabela[Datum],A${i},ProdajaTabela[Prihod (RSD)]))` };
    daily.getCell(i, 3).value = { formula: `IF(A${i}="","",SUMIF(ProdajaTabela[Datum],A${i},ProdajaTabela[Profit (RSD)]))` };
    daily.getCell(i, 4).value = { formula: `IF(A${i}="","",SUMIF(ProdajaTabela[Datum],A${i},ProdajaTabela[Količina]))` };
    for (let c = 2; c <= 3; c++) daily.getCell(i, c).numFmt = '#,##0.00';
  }
  daily.getCell("A40").value = "Ukupno";
  for (const column of ["B", "C", "D"]) daily.getCell(`${column}40`).value = { formula: `SUM(${column}8:${column}38)` };
  [18, 24, 24, 16].forEach((width, index) => { daily.getColumn(index + 1).width = width; });
  sheet.getColumn(8).width = 32;
  workbook.calcProperties.fullCalcOnLoad = true;
  workbook.calcProperties.calcMode = "auto";
  return { added: added.length, skipped: rows.length - added.length, linked };
}

export async function exportWorkbook(rows, catalog = []) {
  if (!catalog.length) catalog = [...new Map(rows.filter(row => !row.oneOff).map(row => [row.name, { name: row.name, cost: row.cost }])).values()];
  const workbook = new ExcelJS.Workbook();
  const prices = workbook.addWorksheet("Proizvodi");
  prices.addTable({ name: "ProizvodiTabela", ref: "A7", headerRow: true,
    columns: [{ name: "Proizvod" }, { name: "Nabavna / kom." }],
    rows: catalog.map(item => [item.name, item.cost]) });
  prices.getColumn(1).width = 44; prices.getColumn(2).width = 20;
  const sheet = workbook.addWorksheet("Prodaja za prenos");
  sheet.addRow(SALES_HEADERS);
  rows.forEach((row, index) => writeRow(sheet, index + 2, row));
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  [16, 44, 12, 20, 20, 20, 20, 36].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  const help = workbook.addWorksheet("Uputstvo");
  ["Ovaj fajl sadrži samo izabrane porudžbine. Nije zamena za glavnu evidenciju.",
    "Za Excel Online koristi Kopiraj iz aplikacije: formule tada rade u bilo kom redu.",
    "Nalepi u prvi prazan red kartice Prodaja, kolone A:H. Zaglavlje H7: ID stavke.",
    "Posle provere online tabele potvrdi prenos u aplikaciji. Ne lepi isti prenos dva puta.",
    "Nabavna cena se računa iz kartice Proizvodi. Izmena nabavne cene menja i profit starih prodaja; stvarna prodajna cena ostaje sačuvana.",
    "Jednokratni proizvodi zadržavaju ručno unetu nabavnu cenu. Ne dodaju se u Proizvodi; ne menjaj oznaku :once na kraju njihovog ID-a.",
    "Profit je razlika prodajne i nabavne vrednosti robe, bez poreza, dostave i drugih troškova."]
    .forEach(text => help.addRow([text]));
  help.getColumn(1).width = 125;
  workbook.calcProperties.fullCalcOnLoad = true;
  return workbook.xlsx.writeBuffer();
}

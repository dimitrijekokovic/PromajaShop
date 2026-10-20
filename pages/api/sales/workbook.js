import multiparty from "multiparty";
import { readFile, unlink } from "fs/promises";
import clientPromise from "@/lib/mongodb";
import { isAdminRequest } from "../auth/[...nextauth]";
import { appendSales, readWorkbook, workbookCatalog } from "@/lib/salesWorkbook.mjs";
import { salesCatalog } from "@/lib/sales.mjs";

export const config = { api: { bodyParser: false }, maxDuration: 60 };

export default async function handler(req, res) {
  if (!await isAdminRequest(req, res)) return;
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ message: "Metod nije podržan." });
  }
  const paths = [];
  try {
    const form = new multiparty.Form({ maxFilesSize: 3 * 1024 * 1024, maxFieldsSize: 32 * 1024 });
    form.on("file", (_, file) => paths.push(file.path));
    const { fields, files } = await new Promise((resolve, reject) => {
      form.parse(req, (error, fields, files) => error ? reject(error) : resolve({ fields, files }));
    });
    const file = files.workbook?.[0];
    if (!file || !/\.xlsx$/i.test(file.originalFilename || "")) throw new Error("Izaberi .xlsx fajl, do 3 MB.");
    const workbook = await readWorkbook(await readFile(file.path));
    const db = (await clientPromise).db();
    if (fields.action?.[0] === "catalog") {
      const catalog = salesCatalog(workbookCatalog(workbook));
      await db.collection("sales_settings").updateOne({ _id: "excel" },
        { $set: { catalog, updatedAt: new Date() } }, { upsert: true });
      return res.json({ message: `Učitano ${catalog.length} proizvoda i nabavne cene iz Excela.` });
    }
    const linking = fields.action?.[0] === "link_costs";
    if (fields.action?.[0] !== "append" && !linking) throw new Error("Nepoznata akcija.");
    const ids = JSON.parse(fields.ids?.[0] || "[]");
    if (!Array.isArray(ids) || (!linking && !ids.length) || ids.length > 100 ||
        ids.some(id => typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) throw new Error("Izaberi pripremljene porudžbine.");
    const records = linking ? [] : await db.collection("sales_ledger").find({ _id: { $in: ids } }).sort({ date: 1, _id: 1 }).toArray();
    if (!linking && records.length !== new Set(ids).size) throw new Error("Pripremljene porudžbine nisu pronađene.");
    const result = appendSales(workbook, records.flatMap(record => record.rows));
    const buffer = await workbook.xlsx.writeBuffer();
    await db.collection("sales_settings").updateOne({ _id: "excel" },
      { $set: { catalog: salesCatalog(workbookCatalog(workbook)), updatedAt: new Date() } }, { upsert: true });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="Promaja-evidencija-dopunjena.xlsx"');
    res.setHeader("X-Sales-Added", String(result.added));
    res.setHeader("X-Sales-Skipped", String(result.skipped));
    res.setHeader("X-Sales-Linked", String(result.linked));
    return res.send(Buffer.from(buffer));
  } catch (error) {
    return res.status(400).json({ message: error.message || "Excel fajl nije moguće obraditi." });
  } finally {
    await Promise.allSettled(paths.map(path => unlink(path)));
  }
}

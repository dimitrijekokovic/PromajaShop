import { readFile, mkdir, writeFile } from "node:fs/promises";
import { appendSales, readWorkbook } from "../lib/salesWorkbook.mjs";

const input = process.argv[2];
const output = process.argv[3] || "artifacts/Promaja_evidencija-pripremljena.xlsx";
if (!input) throw new Error("Usage: node scripts/prepare-sales-workbook.mjs <input.xlsx> [output.xlsx]");
const workbook = await readWorkbook(await readFile(input));
appendSales(workbook, []);
await mkdir("artifacts", { recursive: true });
await writeFile(output, await workbook.xlsx.writeBuffer());
console.log(`Prepared workbook: ${output}. No orders were added.`);

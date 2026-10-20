import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { isAdminRequest } from "../auth/[...nextauth]";
import seedCatalog from "@/data/sales-catalog.json";
import { deliveryDate, getDeliveryStatus, prepareSale, proposeRows, saleAtCatalogPrices, salesCatalog, summarizeSales } from "@/lib/sales.mjs";
import { exportWorkbook } from "@/lib/salesWorkbook.mjs";

const orderProjection = { products: 1, total: 1, status: 1,
  "bex.currentStatusName": 1, "bex.stateName": 1, "bex.shipmentState": 1,
  "bex.deliveryDate": 1, "bex.salesDeliveredAt": 1, "bex.currentStatusAt": 1,
  "bex.shipmentDetails.deliveryDate": 1, "bex.shipmentDetails.stateName": 1,
  "bex.shipmentDetails.shipmentState": 1, "bex.cancelledAt": 1,
  "bex.codPaid": 1, "bex.codPaidAt": 1, "bex.trackingValue": 1,
  "bex.shipmentId": 1, bexShipmentId: 1, bexTrackingValue: 1 };

export default async function handler(req, res) {
  if (!await isAdminRequest(req, res)) return;
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ message: "Metod nije podržan." });
  }
  try {
    const db = (await clientPromise).db();
    const ledger = db.collection("sales_ledger");
    const settings = await db.collection("sales_settings").findOne({ _id: "excel" });
    const catalog = salesCatalog(settings?.catalog || seedCatalog);
    if (req.method === "GET") {
      const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || "")
        ? req.query.month : new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade" }).format(new Date()).slice(0, 7);
      const [orders, records, savedMappings] = await Promise.all([
        db.collection("orders").find({ $or: [
          { status: { $in: ["delivered", "cod_paid"] } }, { "bex.codPaid": true },
          { "bex.currentStatusName": /ispor|dostavljeno|delivered|isplaćena|isplacena/i },
          { "bex.stateName": /ispor|dostavljeno|delivered|isplaćena|isplacena/i },
          { "bex.shipmentDetails.stateName": /ispor|dostavljeno|delivered|isplaćena|isplacena/i },
          { "bex.shipmentState": /^5(?:\D|$)|ispor|delivered|isplacena/i },
          { "bex.shipmentState": 5 },
          { "bex.shipmentDetails.shipmentState": /^5(?:\D|$)|ispor|delivered|isplacena/i },
          { "bex.shipmentDetails.shipmentState": 5 },
        ] }, { projection: orderProjection }).toArray(),
        ledger.find({}).sort({ preparedAt: -1 }).toArray(),
        db.collection("sales_product_mappings").find({}).toArray(),
      ]);
      const recorded = new Set(records.map(record => record._id));
      const pricedRecords = records.map(record => saleAtCatalogPrices(record, catalog));
      const mappings = Object.fromEntries(savedMappings.map(item => [item._id, item.name]));
      const candidates = orders.filter(order => getDeliveryStatus(order) && !recorded.has(String(order._id)))
        .map(order => ({ id: String(order._id), date: deliveryDate(order),
          codPaid: order.bex?.codPaid === true || order.status === "cod_paid",
          shipmentId: String(order.bex?.trackingValue || order.bexTrackingValue || order.bex?.shipmentId || order.bexShipmentId || ""),
          products: proposeRows(order, catalog, mappings) }))
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      return res.json({ catalog, catalogUpdatedAt: settings?.updatedAt || null, candidates,
        pending: pricedRecords.filter(record => !record.confirmedAt),
        history: pricedRecords.filter(record => record.confirmedAt && record.date.startsWith(month)),
        daily: summarizeSales(pricedRecords, month), month });
    }

    if (req.body?.action === "prepare") {
      const inputs = req.body.orders;
      if (!Array.isArray(inputs) || !inputs.length || inputs.length > 100 ||
          inputs.some(item => !/^[a-f\d]{24}$/i.test(item.id || "")) ||
          new Set(inputs.map(item => item.id)).size !== inputs.length) {
        return res.status(400).json({ message: "Izaberi od 1 do 100 različitih porudžbina." });
      }
      const orders = await db.collection("orders").find({ _id: { $in: inputs.map(input => new ObjectId(input.id)) } },
        { projection: orderProjection }).toArray();
      const existing = await ledger.find({ _id: { $in: inputs.map(item => item.id) } }).toArray();
      const snapshots = [];
      for (const input of inputs) {
        if (existing.some(record => record._id === input.id)) continue;
        const order = orders.find(item => String(item._id) === input.id);
        if (!order) throw new Error("Porudžbina više ne postoji. Osveži pregled.");
        snapshots.push({ order, snapshot: prepareSale(order, input, catalog) });
        for (const product of input.products) {
          if (product.oneOff === true) continue;
          if (catalog.find(item => item.name === product.name)?.cost !== product.cost) {
            throw new Error(`Nabavna cena za „${product.name}” je promenjena. Osveži pregled; cene se menjaju u Excel kartici Proizvodi, pa učitavaju ovde.`);
          }
        }
      }
      // The order ID is the ledger primary key. Concurrent requests and retries
      // always reuse the original immutable price/cost snapshot.
      for (const { order, snapshot } of snapshots) {
        await ledger.updateOne({ _id: snapshot._id }, { $setOnInsert: snapshot }, { upsert: true });
        for (let i = 0; i < order.products.length; i++) {
          if (snapshot.rows[i].oneOff) continue;
          await db.collection("sales_product_mappings").updateOne(
            { _id: String(order.products[i].productId || order.products[i].name) },
            { $set: { name: snapshot.rows[i].name } }, { upsert: true });
        }
      }
      return res.json({ message: "Pripremljeno. Prenesi u Excel, pa potvrdi upis." });
    }

    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 ||
        ids.some(id => typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) {
      return res.status(400).json({ message: "Izaberi pripremljene porudžbine (najviše 100)." });
    }
    if (req.body.action === "confirm") {
      await ledger.updateMany({ _id: { $in: ids }, confirmedAt: null }, { $set: { confirmedAt: new Date() } });
      return res.json({ message: "Prenos u Excel je potvrđen." });
    }
    if (req.body.action === "discard") {
      // Only prepared entries can be discarded; exported history stays intact.
      await ledger.deleteMany({ _id: { $in: ids }, confirmedAt: null });
      return res.json({ message: "Priprema poništena. Porudžbine su ponovo dostupne za izbor." });
    }
    if (req.body.action === "download") {
      const records = await ledger.find({ _id: { $in: ids } }).sort({ date: 1, _id: 1 }).toArray();
      if (records.length !== new Set(ids).size) throw new Error("Neke pripremljene porudžbine više ne postoje.");
      const buffer = await exportWorkbook(records.flatMap(record => saleAtCatalogPrices(record, catalog).rows), catalog);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", 'attachment; filename="Promaja-prodaja-prenos.xlsx"');
      return res.send(Buffer.from(buffer));
    }
    return res.status(400).json({ message: "Nepoznata akcija." });
  } catch (error) {
    console.error("Sales operation failed:", error.message);
    if (/Mongo|querySrv|ECONN|ETIMEDOUT|ETIMEOUT/i.test(`${error.name} ${error.message}`)) {
      return res.status(503).json({ message: "Baza trenutno nije dostupna. Pokušaj ponovo kasnije." });
    }
    return res.status(400).json({ message: error.message || "Evidencija prodaje trenutno nije dostupna." });
  }
}

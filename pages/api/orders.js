import Cors from "cors";
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { isAdminRequest } from "./auth/[...nextauth]";

const cors = Cors({
  origin: "http://localhost:3001",
  methods: ["GET", "POST", "PUT", "DELETE"],
});

function getBexOrdersStartDate() {
  const configuredDate = process.env.BEX_ORDERS_START_DATE
    ? new Date(process.env.BEX_ORDERS_START_DATE)
    : null;

  if (configuredDate && !Number.isNaN(configuredDate.getTime())) {
    return configuredDate;
  }

  return new Date("2026-08-07T22:00:00.000Z");
}

function getBexStatusFilter(status) {
  const scopedFilter = status === "all"
    ? {}
    : { createdAt: { $gte: getBexOrdersStartDate() } };

  switch (status) {
    case "not_created":
      return {
        ...scopedFilter,
        $and: [
          {
            $or: [
              { bexShipmentId: { $exists: false } },
              { bexShipmentId: null },
              { bexShipmentId: "" },
            ],
          },
          {
            $or: [
              { bexTrackingValue: { $exists: false } },
              { bexTrackingValue: null },
              { bexTrackingValue: "" },
            ],
          },
          {
            $or: [
              { "bex.shipmentId": { $exists: false } },
              { "bex.shipmentId": null },
              { "bex.shipmentId": "" },
            ],
          },
          {
            $or: [
              { "bex.trackingValue": { $exists: false } },
              { "bex.trackingValue": null },
              { "bex.trackingValue": "" },
            ],
          },
          {
            $or: [
              { "bex.cancelledAt": { $exists: false } },
              { "bex.cancelledAt": null },
            ],
          },
        ],
      };
    case "active":
      return {
        ...scopedFilter,
        $and: [
          {
            $or: [
              { bexShipmentId: { $nin: [null, ""] } },
              { bexTrackingValue: { $nin: [null, ""] } },
              { "bex.shipmentId": { $nin: [null, ""] } },
              { "bex.trackingValue": { $nin: [null, ""] } },
            ],
          },
          {
            $or: [
              { "bex.cancelledAt": { $exists: false } },
              { "bex.cancelledAt": null },
            ],
          },
          { "bex.currentStatusName": { $not: /storn|ispor|delivered/i } },
        ],
      };
    case "recorded":
      return { ...scopedFilter, "bex.currentStatusName": /evident/i };
    case "delivered":
      return { ...scopedFilter, "bex.currentStatusName": /ispor|delivered/i };
    case "problem":
      return {
        ...scopedFilter,
        $or: [
          { "bex.lastError": { $nin: [null, ""] } },
          { "bex.currentStatusName": /gres|problem|vracen/i },
        ],
      };
    case "cancelled":
      return {
        ...scopedFilter,
        $or: [
          { "bex.cancelledAt": { $exists: true, $ne: null } },
          { "bex.currentStatusName": /storn/i },
        ],
      };
    default:
      return {};
  }
}

function runMiddleware(req, res, fn) {
  return new Promise((resolve, reject) => {
    fn(req, res, (result) => {
      if (result instanceof Error) {
        return reject(result);
      }
      return resolve(result);
    });
  });
}

export default async function handler(req, res) {
  await runMiddleware(req, res, cors);

  const client = await clientPromise;
  const db = client.db();

  // Storefront checkout owns public order creation; every admin operation requires authentication.
  if (["GET", "POST", "PUT", "DELETE"].includes(req.method)) {
    const isAdmin = await isAdminRequest(req, res);
    if (!isAdmin) return;
  }

  if (req.method === "GET") {
    const {
      email,
      stats,
      page = 1,
      limit = 10,
      month,
      year,
      bexStatus = "all",
    } = req.query;

    if (stats === "true") {
      try {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfWeek = new Date(startOfToday);
        startOfWeek.setDate(startOfWeek.getDate() - now.getDay());
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const ordersToday = await db.collection("orders").find({
          createdAt: { $gte: startOfToday },
        }).toArray();

        const ordersWeek = await db.collection("orders").find({
          createdAt: { $gte: startOfWeek },
        }).toArray();

        const ordersMonth = await db.collection("orders").find({
          createdAt: { $gte: startOfMonth },
        }).toArray();

        const stats = {
          dailyOrders: ordersToday.length,
          dailyRevenue: ordersToday.reduce((sum, order) => sum + order.total, 0),
          weeklyOrders: ordersWeek.length,
          weeklyRevenue: ordersWeek.reduce((sum, order) => sum + order.total, 0),
          monthlyOrders: ordersMonth.length,
          monthlyRevenue: ordersMonth.reduce((sum, order) => sum + order.total, 0),
        };

        return res.status(200).json(stats);
      } catch (error) {
        console.error("Error fetching statistics:", error);
        return res.status(500).json({ message: "Error fetching statistics" });
      }
    }

    if (month && year) {
      try {
          const startOfMonth = new Date(year, month - 1, 1);
          const endOfMonth = new Date(year, month, 0);
          const ordersInMonth = await db.collection("orders").find({
              createdAt: { $gte: startOfMonth, $lte: endOfMonth },
          }).toArray();
  
          const totalRevenue = ordersInMonth.reduce((sum, order) => sum + (order.total || 0), 0);
  
          return res.status(200).json({
              orders: ordersInMonth.length,
              revenue: totalRevenue,
          });
      } catch (error) {
          console.error("Error fetching monthly orders:", error);
          return res.status(500).json({ message: "Error fetching monthly orders" });
      }
  }
  

    try {
      const skip = (page - 1) * limit;
      const filter = {
        ...(email ? { email } : {}),
        ...getBexStatusFilter(bexStatus),
      };

      const total = await db.collection("orders").countDocuments(filter);
      const orders = await db
        .collection("orders")
        .find(filter)
        .sort({ createdAt: -1 }) // Sort from newest to oldest
        .skip(Number(skip))
        .limit(Number(limit))
        .toArray();

      return res.status(200).json({ orders, total });
    } catch (error) {
      console.error("Error fetching orders:", error);
      return res.status(500).json({ message: "Error fetching orders" });
    }
  } else if (req.method === "POST") {
    try {
      const {
        name,
        email,
        phoneNumber,
        city,
        postalCode,
        streetAddress,
        country,
        cartProducts,
      } = req.body;

      if (!name || !email || !phoneNumber || !cartProducts?.length) {
        return res.status(400).json({ success: false, message: "Invalid data" });
      }

      const detailedProducts = await Promise.all(
        cartProducts.map(async (prod) => {
          try {
            const productData = await db.collection("products").findOne({
              _id: new ObjectId(prod.productId),
            });
      
            if (!productData) {
              throw new Error(`Product with ID ${prod.productId} not found.`);
            }
      
            // Ako nema dovoljno na stanju, ne smanjujemo zalihe, ali čuvamo ime proizvoda
            if (productData.stock < prod.quantity) {
              console.warn(
                `Warning: Not enough stock for product ${productData.title}, ordered: ${prod.quantity}, available: ${productData.stock}`
              );
      
              return {
                productId: prod.productId,
                quantity: prod.quantity,
                name: productData.title, // Uvek čuvamo pravo ime
                price: productData.price,
              };
            }
      
            // Smanjujemo zalihe samo ako ih ima dovoljno
            await db.collection("products").updateOne(
              { _id: new ObjectId(prod.productId) },
              { $inc: { stock: -prod.quantity } }
            );
      
            return {
              productId: prod.productId,
              quantity: prod.quantity,
              name: productData.title, // Uvek čuvamo pravo ime
              price: productData.price,
            };
          } catch (error) {
            console.error(error.message);
            return {
              productId: prod.productId,
              quantity: prod.quantity,
              name: "Nepoznat proizvod", // Ipak dodajemo nešto umesto "Unknown product"
              price: 0,
            };
          }
        })
      );
      
      

      const totalPrice = detailedProducts.reduce(
        (acc, prod) => acc + prod.quantity * prod.price,
        0
      );

      const newOrder = await db.collection("orders").insertOne({
        name,
        email,
        phoneNumber,
        city,
        postalCode,
        streetAddress,
        country,
        products: detailedProducts,
        total: totalPrice,
        status: "pending",
        createdAt: new Date(),
      });

      return res.status(201).json({ success: true, orderId: newOrder.insertedId });
    } catch (error) {
      console.error("Error creating order:", error);
      return res.status(500).json({ success: false, message: "Server error" });
    }
  } else if (req.method === "PUT") {
    const { id } = req.query;
    const { name, phoneNumber, city, postalCode, streetAddress, country } = req.body;

    if (!id || !ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Valid order ID is required" });
    }

    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (phoneNumber !== undefined) updates.phoneNumber = String(phoneNumber).trim();
    if (city !== undefined) updates.city = String(city).trim();
    if (postalCode !== undefined) updates.postalCode = String(postalCode).trim();
    if (streetAddress !== undefined) {
      updates.streetAddress = String(streetAddress).trim();
    }
    if (country !== undefined) updates.country = String(country).trim();

    if (
      !updates.name ||
      !updates.phoneNumber ||
      !updates.city ||
      !updates.postalCode ||
      !updates.streetAddress
    ) {
      return res.status(400).json({ message: "Delivery fields are required" });
    }

    try {
      const existingOrder = await db.collection("orders").findOne(
        { _id: new ObjectId(id) },
        { projection: { bex: 1, bexShipmentId: 1 } },
      );

      if (!existingOrder) {
        return res.status(404).json({ message: "Order not found" });
      }

      if (
        existingOrder.bex?.shipmentId ||
        existingOrder.bexShipmentId ||
        existingOrder.bex?.trackingValue
      ) {
        return res.status(409).json({
          message: "Cancel the Bex shipment before changing delivery address",
        });
      }

      const result = await db.collection("orders").findOneAndUpdate(
        { _id: new ObjectId(id) },
        {
          $set: {
            ...updates,
            "bex.lastAddressResolution": null,
            "bex.lastPreviewRequest": null,
            "bex.lastError": "",
            "bex.lastErrorAt": null,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );

      return res.status(200).json({ order: result.value });
    } catch (error) {
      console.error("Error updating order delivery fields:", error);
      return res.status(500).json({ message: "Error updating order" });
    }
  } else if (req.method === "DELETE") {
    const { id } = req.query;
    if (!id) {
      return res.status(400).json({ message: "Order ID is required" });
    }
    try {
      await db.collection("orders").deleteOne({ _id: new ObjectId(id) });
      return res.status(200).json({ message: "Order successfully deleted" });
    } catch (error) {
      return res.status(500).json({ message: "Error deleting order" });
    }
  } else {
    res.setHeader("Allow", ["GET", "POST", "PUT", "DELETE"]);
    res.status(405).json({ message: `Method ${req.method} not allowed` });
  }
}

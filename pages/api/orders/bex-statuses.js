import clientPromise from "@/lib/mongodb";
import { getBexConfig } from "@/lib/bex";
import {
  fetchBexShipmentSync,
  getBexSyncUpdateFields,
  getOrderShipmentId,
} from "@/lib/bexStatus";
import { ObjectId } from "mongodb";
import { isAdminRequest } from "../auth/[...nextauth]";

const STATUS_REFRESH_WINDOW_MS = 30 * 60 * 1000;
const MAX_BATCH_SIZE = 15;

export const config = {
  maxDuration: 60,
};

function isFinishedOrder(order) {
  const statusName = String(order?.bex?.currentStatusName || "").toLowerCase();

  return (
    Boolean(order?.bex?.cancelledAt) ||
    statusName.includes("storn") ||
    statusName.includes("ispor") ||
    statusName.includes("delivered")
  );
}

function shouldRefreshOrder(order, force) {
  if (!getOrderShipmentId(order)) return false;
  if (!force && isFinishedOrder(order)) return false;

  const checkedAt = order?.bex?.statusCheckedAt
    ? new Date(order.bex.statusCheckedAt)
    : null;
  if (force || !checkedAt || Number.isNaN(checkedAt.getTime())) return true;

  return Date.now() - checkedAt.getTime() > STATUS_REFRESH_WINDOW_MS;
}

export default async function handler(req, res) {
  const isAdmin = await isAdminRequest(req, res);
  if (!isAdmin) return;

  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ message: `Method ${req.method} not allowed` });
  }

  const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
  const force = Boolean(req.body?.force);
  const validIds = orderIds
    .filter((id) => ObjectId.isValid(id))
    .slice(0, MAX_BATCH_SIZE)
    .map((id) => new ObjectId(id));

  if (!validIds.length) {
    return res.status(400).json({ message: "No valid order IDs provided" });
  }

  const client = await clientPromise;
  const db = client.db();
  const config = getBexConfig();
  const orders = await db
    .collection("orders")
    .find({ _id: { $in: validIds } })
    .toArray();

  const updatedOrders = [];
  const skipped = [];
  const errors = [];

  for (const order of orders) {
    const shipmentId = getOrderShipmentId(order);

    if (!shouldRefreshOrder(order, force)) {
      skipped.push(String(order._id));
      continue;
    }

    try {
      const {
        status,
        currentStatus,
        shipmentDetailsResponse,
        shipmentDetails,
      } = await fetchBexShipmentSync(shipmentId, config);

      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: getBexSyncUpdateFields({
            status,
            currentStatus,
            shipmentDetailsResponse,
            shipmentDetails,
            existingOrder: order,
          }),
        },
      );

      const updatedOrder = await db
        .collection("orders")
        .findOne({ _id: order._id });
      updatedOrders.push(updatedOrder);
    } catch (error) {
      errors.push({
        orderId: String(order._id),
        shipmentId,
        message: error.message,
      });
      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: {
            "bex.lastError": error.message,
            "bex.lastErrorAt": new Date(),
          },
        },
      );
    }
  }

  return res.status(errors.length ? 207 : 200).json({
    updatedOrders,
    skipped,
    errors,
  });
}

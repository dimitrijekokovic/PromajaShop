import clientPromise from "@/lib/mongodb";
import {
  bexRequest,
  buildBexPostShipmentsHttpOptions,
  buildBexPostShipmentsRequest,
  buildResolvedBexShipmentPayload,
  extractCreatedShipment,
  getBexPaymentConfigErrors,
  getBexPaymentSummary,
  getBexConfig,
  getMissingBexConfig,
} from "@/lib/bex";
import { getOrderShipmentId } from "@/lib/bexStatus";
import { ObjectId } from "mongodb";
import { isAdminRequest } from "../auth/[...nextauth]";

const MAX_BULK_CREATE = 10;

export const config = {
  maxDuration: 60,
};

function getBexOrdersStartDate() {
  const configuredDate = process.env.BEX_ORDERS_START_DATE
    ? new Date(process.env.BEX_ORDERS_START_DATE)
    : null;

  if (configuredDate && !Number.isNaN(configuredDate.getTime())) {
    return configuredDate;
  }

  return new Date("2026-08-07T22:00:00.000Z");
}

function isBeforeBexScope(order) {
  const createdAt = order?.createdAt ? new Date(order.createdAt) : null;
  return (
    !createdAt ||
    Number.isNaN(createdAt.getTime()) ||
    createdAt < getBexOrdersStartDate()
  );
}

function getOrderLabel(order) {
  return `${order.name || "Kupac"} - ${order.city || ""}, ${
    order.streetAddress || ""
  }`.trim();
}

export default async function handler(req, res) {
  try {
    const isAdmin = await isAdminRequest(req, res);
    if (!isAdmin) return;

    if (req.method !== "POST") {
      res.setHeader("Allow", ["POST"]);
      return res.status(405).json({ message: `Method ${req.method} not allowed` });
    }

    const orderIds = Array.isArray(req.body?.orderIds) ? req.body.orderIds : [];
    const validIds = orderIds
      .filter((id) => ObjectId.isValid(id))
      .slice(0, MAX_BULK_CREATE)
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
      .sort({ createdAt: -1 })
      .toArray();

    const created = [];
    const skipped = [];
    const errors = [];
    const updatedOrders = [];

    for (const order of orders) {
    const orderId = String(order._id);
    const orderLabel = getOrderLabel(order);

    if (isBeforeBexScope(order)) {
      skipped.push({
        orderId,
        orderLabel,
        reason: "Porudzbina je starija od Bex integracije.",
      });
      continue;
    }

    if (getOrderShipmentId(order)) {
      skipped.push({
        orderId,
        orderLabel,
        reason: "Bex posiljka vec postoji.",
      });
      continue;
    }

    try {
      const { payload, addressResolution } =
        await buildResolvedBexShipmentPayload(order, config);
      const missingConfig = getMissingBexConfig(config, payload.payToSender);
      const paymentSummary = getBexPaymentSummary(order, config);
      const paymentConfigErrors = getBexPaymentConfigErrors(config);

      if (missingConfig.length) {
        skipped.push({
          orderId,
          orderLabel,
          reason: `Nedostaje Bex konfiguracija: ${missingConfig.join(", ")}`,
        });
        continue;
      }

      if (paymentConfigErrors.length) {
        skipped.push({
          orderId,
          orderLabel,
          reason: paymentConfigErrors[0],
        });
        continue;
      }

      if (!addressResolution.used) {
        const bex = {
          ...(order.bex || {}),
          deliveryFee: paymentSummary.deliveryFee,
          collectionAmount: paymentSummary.collectionAmount,
          freeDeliveryThreshold: paymentSummary.freeDeliveryThreshold,
          payType: paymentSummary.payType,
          senderPaysDelivery: paymentSummary.senderPaysDelivery,
          payToSender: payload.payToSender,
          lastPayload: payload,
          lastAddressResolution: addressResolution,
          lastError:
            addressResolution.error ||
            "Bex nije potvrdio adresu primaoca.",
          lastErrorAt: new Date(),
        };

        await db.collection("orders").updateOne(
          { _id: order._id },
          { $set: { bex } },
        );

        const updatedOrder = await db
          .collection("orders")
          .findOne({ _id: order._id });
        updatedOrders.push(updatedOrder);
        skipped.push({
          orderId,
          orderLabel,
          reason: bex.lastError,
        });
        continue;
      }

      const bexRequestPayload = buildBexPostShipmentsRequest(payload, config);
      const bexResponse = await bexRequest(config.postShipmentsPath, {
        method: "POST",
        ...buildBexPostShipmentsHttpOptions(bexRequestPayload, config),
      });
      const shipment = extractCreatedShipment(bexResponse);
      const bex = {
        ...shipment,
        createdAt: new Date(),
        cancelledAt: null,
        cancelResponse: null,
        currentStatusName: "Kreirano",
        deliveryFee: paymentSummary.deliveryFee,
        collectionAmount: paymentSummary.collectionAmount,
        freeDeliveryThreshold: paymentSummary.freeDeliveryThreshold,
        payType: paymentSummary.payType,
        senderPaysDelivery: paymentSummary.senderPaysDelivery,
        payToSender: payload.payToSender,
        lastPayload: payload,
        lastAddressResolution: addressResolution,
        lastResponse: bexResponse,
        lastError: "",
      };

      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: {
            bex,
            bexShipmentId: shipment.shipmentId,
            bexTrackingValue: shipment.trackingValue,
            status: "ready_to_ship",
          },
        },
      );

      const updatedOrder = await db
        .collection("orders")
        .findOne({ _id: order._id });
      updatedOrders.push(updatedOrder);
      created.push({
        orderId,
        orderLabel,
        shipmentId: shipment.shipmentId,
        trackingValue: shipment.trackingValue,
      });
    } catch (error) {
      errors.push({
        orderId,
        orderLabel,
        reason: error.message,
      });

      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: {
            "bex.lastError": error.message,
            "bex.lastErrorAt": new Date(),
            "bex.lastResponse": error.data || null,
            "bex.lastHttpStatus": error.status || null,
          },
        },
      );

      const updatedOrder = await db
        .collection("orders")
        .findOne({ _id: order._id });
      updatedOrders.push(updatedOrder);
    }
  }

    return res.status(errors.length ? 207 : 200).json({
      created,
      skipped,
      errors,
      updatedOrders,
      maxBatchSize: MAX_BULK_CREATE,
    });
  } catch (error) {
    console.error("Bex bulk create fatal error:", error);
    return res.status(500).json({
      message: error.message || "Bex bulk create failed",
      created: [],
      skipped: [],
      errors: [
        {
          orderId: "",
          orderLabel: "Batch",
          reason: error.message || "Neocekivana greska.",
        },
      ],
      updatedOrders: [],
      maxBatchSize: MAX_BULK_CREATE,
    });
  }
}

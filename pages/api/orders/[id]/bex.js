import clientPromise from "@/lib/mongodb";
import {
  bexRequest,
  bexShipmentsRequest,
  buildBexPostShipmentsHttpOptions,
  buildBexPostShipmentsRequest,
  buildResolvedBexShipmentPayload,
  extractCreatedShipment,
  getBexPaymentConfigErrors,
  getBexPaymentSummary,
  getBexConfig,
  getMissingBexConfig,
} from "@/lib/bex";
import {
  fetchBexShipmentSync,
  getBexSyncUpdateFields,
  getOrderShipmentId,
} from "@/lib/bexStatus";
import { ObjectId } from "mongodb";
import { isAdminRequest } from "../../auth/[...nextauth]";

export const config = {
  maxDuration: 60,
};

function isValidObjectId(id) {
  return ObjectId.isValid(id);
}

function getCancelPayload(shipmentId) {
  return {
    shipmentId: Number(shipmentId),
  };
}

function maskAccountNumber(value = "") {
  const account = String(value);
  if (account.length <= 6) return account ? "***" : "";

  return `${account.slice(0, 3)}***${account.slice(-4)}`;
}

function getPreviewPayload(payload) {
  return {
    ...payload,
    sendersAccountNumber: maskAccountNumber(payload.sendersAccountNumber),
  };
}

function getPreviewRequest(request) {
  return {
    ...request,
    shipmentslist: request.shipmentslist.map(getPreviewPayload),
  };
}

function getBexPatchFromUpdateFields(updateFields) {
  return Object.fromEntries(
    Object.entries(updateFields)
      .filter(([key]) => key.startsWith("bex."))
      .map(([key, value]) => [key.replace(/^bex\./, ""), value]),
  );
}

function findParcelLabel(value) {
  if (!value || typeof value !== "object") return "";

  for (const [key, nestedValue] of Object.entries(value)) {
    if (key.toLowerCase() === "parcellabel" && typeof nestedValue === "string") {
      return nestedValue;
    }

    if (nestedValue && typeof nestedValue === "object") {
      const nestedLabel = findParcelLabel(nestedValue);
      if (nestedLabel) return nestedLabel;
    }
  }

  return "";
}

async function getOrder(db, id) {
  if (!isValidObjectId(id)) return null;
  return db.collection("orders").findOne({ _id: new ObjectId(id) });
}

export default async function handler(req, res) {
  const isAdmin = await isAdminRequest(req, res);
  if (!isAdmin) return;

  const { id } = req.query;
  const client = await clientPromise;
  const db = client.db();
  const order = await getOrder(db, id);

  if (!order) {
    return res.status(404).json({ message: "Order not found" });
  }

  if (req.method === "GET") {
    const shipmentId = getOrderShipmentId(order);

    if (req.query.action === "status") {
      if (!shipmentId) {
        return res.status(400).json({ message: "Order has no Bex shipment" });
      }

      try {
        const config = getBexConfig();
        const {
          status,
          currentStatus,
          shipmentDetailsResponse,
          shipmentDetails,
        } = await fetchBexShipmentSync(shipmentId, config);
        const updateFields = getBexSyncUpdateFields({
          status,
          currentStatus,
          shipmentDetailsResponse,
          shipmentDetails,
          existingOrder: order,
        });

        await db.collection("orders").updateOne(
          { _id: order._id },
          {
            $set: updateFields,
          },
        );

        return res.status(200).json({
          status,
          currentStatus,
          shipmentDetailsResponse,
          shipmentDetails,
          bex: getBexPatchFromUpdateFields(updateFields),
          localStatus: updateFields.status || order.status,
        });
      } catch (error) {
        await db.collection("orders").updateOne(
          { _id: order._id },
          {
            $set: {
              "bex.lastError": error.message,
              "bex.lastErrorAt": new Date(),
            },
          },
        );
        return res.status(502).json({ message: error.message });
      }
    }

    if (req.query.action === "label") {
      if (!shipmentId) {
        return res.status(400).json({ message: "Order has no Bex shipment" });
      }

      try {
        const config = getBexConfig();
        const labelResponse = await bexShipmentsRequest(
          `${config.getLabelWithPropertiesPath}?shipmentId=${encodeURIComponent(
            shipmentId,
          )}&pageSize=${encodeURIComponent(
            config.labelPageSize,
          )}&pagePosition=1&parcelNo=0`,
          { method: "GET" },
        );
        const parcelLabel = findParcelLabel(labelResponse);

        if (!parcelLabel) {
          const error = new Error("Bex API nije vratio adresnicu.");
          error.data = labelResponse;
          throw error;
        }

        const cleanParcelLabel = parcelLabel.replace(
          /^data:application\/pdf;base64,/i,
          "",
        );
        const buffer = Buffer.from(cleanParcelLabel, "base64");

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
          "Content-Disposition",
          `inline; filename="bex-${shipmentId}-label.pdf"`,
        );
        return res.status(200).send(buffer);
      } catch (error) {
        await db.collection("orders").updateOne(
          { _id: order._id },
          {
            $set: {
              "bex.lastError": error.message,
              "bex.lastErrorAt": new Date(),
              "bex.lastResponse": error.data || null,
            },
          },
        );
        return res.status(502).json({
          message: error.message,
          response: error.data || null,
        });
      }
    }

    return res.status(200).json({
      payload: (await buildResolvedBexShipmentPayload(order)).payload,
      paymentSummary: getBexPaymentSummary(order),
    });
  }

  if (req.method === "POST") {
    const config = getBexConfig();
    const paymentSummary = getBexPaymentSummary(order, config);
    const paymentConfigErrors = getBexPaymentConfigErrors(config);
    const { payload, addressResolution } = await buildResolvedBexShipmentPayload(
      order,
      config,
    );
    const bexRequestPayload = buildBexPostShipmentsRequest(payload, config);

    if (req.body?.preview) {
      return res.status(200).json({
        payload: {
          bodyFormat: config.postShipmentsBodyFormat,
          request: getPreviewRequest(bexRequestPayload),
          addressResolution,
          paymentSummary,
        },
        missingConfig: getMissingBexConfig(config, payload.payToSender),
        paymentConfigErrors,
      });
    }

    const existingShipmentId = getOrderShipmentId(order);
    if (existingShipmentId && !req.body?.force) {
      return res.status(409).json({
        message: "Order already has a Bex shipment",
        shipmentId: existingShipmentId,
      });
    }

    const missingConfig = getMissingBexConfig(config, payload.payToSender);
    if (missingConfig.length) {
      return res.status(400).json({
        message: "Bex configuration is incomplete",
        missingConfig,
      });
    }

    if (paymentConfigErrors.length) {
      return res.status(400).json({
        message: paymentConfigErrors[0],
        paymentConfigErrors,
      });
    }

    if (!addressResolution.used) {
      return res.status(400).json({
        message:
          addressResolution.error ||
          "Bex nije potvrdio adresu primaoca. Ispravite adresu pre kreiranja posiljke.",
        addressResolution,
      });
    }

    let bexResponse = null;

    try {
      bexResponse = await bexRequest(config.postShipmentsPath, {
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

      return res.status(201).json({ bex });
    } catch (error) {
      const bex = {
        ...(order.bex || {}),
        deliveryFee: paymentSummary.deliveryFee,
        collectionAmount: paymentSummary.collectionAmount,
        freeDeliveryThreshold: paymentSummary.freeDeliveryThreshold,
        payType: paymentSummary.payType,
        senderPaysDelivery: paymentSummary.senderPaysDelivery,
        payToSender: payload.payToSender,
        lastPayload: payload,
        lastRequest: bexRequestPayload,
        lastPreviewRequest: getPreviewRequest(bexRequestPayload),
        lastEndpoint: `${config.apiBaseUrl}${config.postShipmentsPath}`,
        lastAddressResolution: addressResolution,
        lastResponse: bexResponse || error.data || null,
        lastHttpStatus: error.status || null,
        lastError: error.message,
        lastErrorAt: new Date(),
      };

      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: { bex },
        },
      );
      return res.status(502).json({
        message: error.message,
        bex: {
          ...bex,
          lastRequest: undefined,
          lastPayload: undefined,
        },
      });
    }
  }

  if (req.method === "DELETE") {
    const shipmentId = getOrderShipmentId(order);
    if (!shipmentId) {
      return res.status(400).json({ message: "Order has no Bex shipment" });
    }

    try {
      const config = getBexConfig();
      const cancelledAt = new Date();
      const bexResponse = await bexRequest(config.deleteShipmentsPath, {
        method: "POST",
        body: JSON.stringify(getCancelPayload(shipmentId)),
      });

      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: {
            "bex.shipmentId": null,
            "bex.trackingValue": null,
            "bex.currentStatusName": "Stornirano",
            "bex.currentStatusLocation": "",
            "bex.currentStatusAt": cancelledAt,
            "bex.cancelledAt": cancelledAt,
            "bex.cancelResponse": bexResponse,
            "bex.lastError": "",
            status: "cancelled",
          },
          $unset: {
            bexShipmentId: "",
            bexTrackingValue: "",
          },
        },
      );

      return res.status(200).json({
        bex: {
          ...(order.bex || {}),
          cancelledAt,
          cancelResponse: bexResponse,
          currentStatusName: "Stornirano",
          currentStatusLocation: "",
          currentStatusAt: cancelledAt,
          lastError: "",
          shipmentId: null,
          trackingValue: null,
        },
        status: "cancelled",
      });
    } catch (error) {
      await db.collection("orders").updateOne(
        { _id: order._id },
        {
          $set: {
            "bex.lastError": error.message,
            "bex.lastErrorAt": new Date(),
          },
        },
      );
      return res.status(502).json({ message: error.message });
    }
  }

  res.setHeader("Allow", ["GET", "POST", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}

import { bexRequest, bexShipmentsRequest, getBexConfig } from "@/lib/bex";
import { getDeliveryStatus } from "@/lib/sales.mjs";

function parseBexDate(value) {
  if (!value) return null;

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeStatusText(value = "") {
  return String(value)
    .toLocaleLowerCase("sr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function getOrderShipmentId(order) {
  return (
    order?.bex?.trackingValue ||
    order?.bexTrackingValue ||
    order?.bex?.shipmentId ||
    order?.bexShipmentId ||
    null
  );
}

export function getLatestBexStatus(statusResponse) {
  const history =
    statusResponse?.listShipmentHistory ||
    statusResponse?.ListShipmentHistory ||
    statusResponse?.shipmentHistory ||
    statusResponse?.history ||
    [];
  const latest = Array.isArray(history) ? history[0] : null;
  const statusName =
    latest?.statusName ||
    latest?.StatusName ||
    statusResponse?.statusName ||
    statusResponse?.StatusName ||
    statusResponse?.eventPrediction ||
    "";
  const statusLocation =
    latest?.statusLocation ||
    latest?.StatusLocation ||
    latest?.location ||
    "";
  const rawTime =
    latest?.timeStamp ||
    latest?.TimeStamp ||
    latest?.statusDate ||
    latest?.StatusDate ||
    latest?.date ||
    "";
  const statusTime = parseBexDate(rawTime);

  return {
    name: statusName ? String(statusName) : "",
    location: statusLocation ? String(statusLocation) : "",
    time: statusTime,
    raw: latest || null,
  };
}

function getListShipmentsPayload(shipmentId, config = getBexConfig()) {
  return {
    lang: config.lang,
    dateFormat: 1,
    shipmentId: Number(shipmentId),
    dateStart: "",
    dateEnd: "",
    receiverName: "",
    status: 0,
    shipmentCategory: 0,
    commentPrivate: "",
    commentPublic: "",
    lastUpdateFrom: "",
  };
}

function getListShipmentItems(response) {
  const root = response?.root || response || {};

  return (
    root.listShipment ||
    root.ListShipment ||
    root.listShipments ||
    root.ListShipments ||
    []
  );
}

export function getFirstBexShipmentDetails(response) {
  const items = getListShipmentItems(response);
  return Array.isArray(items) ? items[0] || null : null;
}

export function getLocalOrderStatusFromBex(currentStatus, shipmentDetails) {
  const statusText = normalizeStatusText(
    [
      currentStatus?.name,
      shipmentDetails?.stateName,
      shipmentDetails?.shipmentState,
    ]
      .filter(Boolean)
      .join(" "),
  );

  if (statusText.includes("storn")) return "cancelled";
  if (statusText.includes("vrac") || statusText.includes("vratiti")) {
    return "returned";
  }
  if (statusText.includes("neispor") || statusText.includes("nije ispor") ||
      statusText.includes("nije dostav")) return "";
  if (statusText.includes("isplacena otkupnina")) return "cod_paid";
  if (statusText.includes("dostavljeno") || statusText.includes("isporuc")) {
    return "delivered";
  }
  if (/^5(?:\D|$)/.test(String(shipmentDetails?.shipmentState || "").trim())) return "delivered";
  if (statusText.includes("preuzet")) return "in_transit";
  if (statusText.includes("evident") || statusText.includes("kreirano")) {
    return "ready_to_ship";
  }

  return "";
}

export function getBexSyncUpdateFields({
  status,
  currentStatus,
  shipmentDetailsResponse,
  shipmentDetails,
  existingOrder,
}) {
  const localStatus = getLocalOrderStatusFromBex(currentStatus, shipmentDetails);
  const codPaid = normalizeStatusText(
    `${currentStatus?.name || ""} ${shipmentDetails?.stateName || ""} ${shipmentDetails?.shipmentState || ""}`,
  ).includes("isplacena otkupnina") ||
    (existingOrder?.bex?.codPaid === true && !["returned", "cancelled"].includes(localStatus));
  const updateFields = {
    "bex.statusResponse": status,
    "bex.statusCheckedAt": new Date(),
    "bex.currentStatusName":
      currentStatus.name ||
      shipmentDetails?.stateName ||
      existingOrder?.bex?.currentStatusName ||
      "Status osvezen",
    "bex.currentStatusLocation": currentStatus.location,
    "bex.currentStatusAt": currentStatus.time,
    "bex.currentStatusRaw": currentStatus.raw,
    "bex.shipmentDetailsResponse": shipmentDetailsResponse || null,
    "bex.shipmentDetails": shipmentDetails || null,
    "bex.stateName": shipmentDetails?.stateName || "",
    "bex.shipmentState": shipmentDetails?.shipmentState || "",
    "bex.totalPrice": Number(shipmentDetails?.totalPrice || 0),
    "bex.pickUpDate": parseBexDate(shipmentDetails?.pickUpDate),
    "bex.deliveryDate": parseBexDate(shipmentDetails?.deliveryDate),
    "bex.lastUpdate": parseBexDate(shipmentDetails?.lastUpdate),
    "bex.complaint": shipmentDetails?.complaint || "",
    "bex.codPaid": codPaid,
    "bex.lastError": "",
  };

  if (codPaid) {
    updateFields["bex.codPaidAt"] =
      existingOrder?.bex?.codPaidAt || parseBexDate(shipmentDetails?.lastUpdate) || new Date();
  }

  if (localStatus) {
    updateFields.status = localStatus;
  }

  const delivery = parseBexDate(shipmentDetails?.deliveryDate) || existingOrder?.bex?.deliveryDate;
  if (delivery) updateFields["bex.deliveryDate"] = delivery;
  if (getDeliveryStatus({ status: localStatus, bex: {
    currentStatusName: currentStatus.name, ...shipmentDetails,
  } }) && !existingOrder?.bex?.salesDeliveredAt) {
    // Keep a stable first observed delivery time even after COD payout updates.
    updateFields["bex.salesDeliveredAt"] = delivery ||
      (localStatus === "delivered" && getDeliveryStatus({
        bex: { currentStatusName: currentStatus.name },
      }) ? currentStatus.time : null);
  }

  return updateFields;
}

export async function fetchBexShipmentSync(shipmentId, config = getBexConfig()) {
  const status = await bexShipmentsRequest(
    `${config.shipmentHistoryPath}?trackingValue=${encodeURIComponent(
      shipmentId,
    )}`,
    { method: "GET" },
  );
  const currentStatus = getLatestBexStatus(status);

  let shipmentDetailsResponse = null;
  let shipmentDetails = null;

  try {
    shipmentDetailsResponse = await bexRequest(config.listShipmentsPath, {
      method: "POST",
      body: JSON.stringify(getListShipmentsPayload(shipmentId, config)),
    });
    shipmentDetails = getFirstBexShipmentDetails(shipmentDetailsResponse);
  } catch (error) {
    shipmentDetailsResponse = {
      state: false,
      err: error.message,
    };
  }

  return {
    status,
    currentStatus,
    shipmentDetailsResponse,
    shipmentDetails,
  };
}

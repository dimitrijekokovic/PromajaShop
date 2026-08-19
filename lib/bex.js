const DEFAULT_BEX_API_BASE_URL = "https://api.bex.rs:62503/ship/api/Ship";
const DEFAULT_BEX_ADDRESSES_BASE_URL =
  "https://integrations.bexexpress.rs/api/Addresses";
const DEFAULT_BEX_SHIPMENTS_BASE_URL =
  "https://integrations.bexexpress.rs/api/Shipments";
const BEX_ADDRESS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const BEX_SENDER_CASH_PAY_TYPE = 1;
const BEX_CANONICAL_SENDER_ACCOUNT_NUMBER = "265000000762578796";
const BEX_DEPRECATED_SENDER_ACCOUNT_NUMBERS = new Set([
  "160600000193657348",
  "205900103161198857",
]);
const bexAddressCache = new Map();

function trimTrailingSlash(value) {
  return value.replace(/\/+$/, "");
}

function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toInteger(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBoolean(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;

  return ["1", "true", "yes", "da"].includes(String(value).toLowerCase());
}

function normalizePhone(value = "") {
  return String(value).replace(/[^\d+]/g, "");
}

function normalizeAccountNumber(value = "") {
  const accountNumber = String(value).replace(/\D/g, "");

  if (!accountNumber || BEX_DEPRECATED_SENDER_ACCOUNT_NUMBERS.has(accountNumber)) {
    return BEX_CANONICAL_SENDER_ACCOUNT_NUMBER;
  }

  return accountNumber;
}

function normalizeSpaces(value = "") {
  return String(value).trim().replace(/\s+/g, " ");
}

function normalizeSearchValue(value = "") {
  return normalizeSpaces(value)
    .toLocaleUpperCase("sr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "DJ");
}

function splitRecipientName(name = "") {
  const parts = normalizeSpaces(name).split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    return { firstName: parts[0] || "", lastName: "" };
  }

  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts.slice(-1).join(""),
  };
}

function parseStreetAddress(value = "") {
  const address = normalizeSpaces(value);
  const match = address.match(/^(.*?)[,\s]+(\d+[a-zA-Z]?(?:\/[a-zA-Z0-9-]+)?)\s*$/);

  if (!match) {
    return {
      street: address,
      houseNumber: 0,
      apartment: "",
    };
  }

  const [, street, numberPart] = match;
  const [houseNumber, apartment = ""] = numberPart.split("/");

  return {
    street: street.trim(),
    houseNumber: toInteger(houseNumber, 0),
    apartment: apartment.trim(),
  };
}

function orderProductsSummary(products = []) {
  return products
    .map((product) => `${product.quantity || 1}x ${product.name || "Proizvod"}`)
    .join(", ")
    .slice(0, 500);
}

function getShipmentWeightFields(config) {
  if (config.shipmentCategory !== 31) return {};

  const shipmentWeight = Math.round(config.shipmentWeight);
  if (!Number.isFinite(shipmentWeight) || shipmentWeight <= 0) return {};

  return { shipmentWeight };
}

function shouldPayToSenderViaAccount(shipmentPayload, config) {
  if (shipmentPayload.payToSender <= 0) return false;

  // Bex requires this flag for COD shipments paid out to the sender account.
  return true;
}

export function getBexConfig() {
  return {
    apiBaseUrl: trimTrailingSlash(
      process.env.BEX_API_BASE_URL || DEFAULT_BEX_API_BASE_URL,
    ),
    addressesBaseUrl: trimTrailingSlash(
      process.env.BEX_ADDRESSES_BASE_URL || DEFAULT_BEX_ADDRESSES_BASE_URL,
    ),
    shipmentsBaseUrl: trimTrailingSlash(
      process.env.BEX_SHIPMENTS_BASE_URL || DEFAULT_BEX_SHIPMENTS_BASE_URL,
    ),
    postShipmentsPath: process.env.BEX_POST_SHIPMENTS_PATH || "/postShipments",
    deleteShipmentsPath:
      process.env.BEX_DELETE_SHIPMENTS_PATH || "/DeleteShipments",
    listShipmentsPath:
      process.env.BEX_LIST_SHIPMENTS_PATH || "/listShipments",
    getLabelWithPropertiesPath:
      process.env.BEX_GET_LABEL_WITH_PROPERTIES_PATH ||
      "/getLabelWithProperties",
    shipmentHistoryPath:
      process.env.BEX_SHIPMENT_HISTORY_PATH || "/shipmentHistory",
    postShipmentsBodyFormat:
      process.env.BEX_POST_SHIPMENTS_BODY_FORMAT || "json",
    authToken: process.env.BEX_AUTH_TOKEN || process.env.BEX_X_AUTH_TOKEN || "",
    clientId: process.env.BEX_CLIENT_ID || "",
    senderUseClientId: toBoolean(process.env.BEX_SENDER_USE_CLIENT_ID, true),
    senderNameType: toInteger(process.env.BEX_SENDER_NAME_TYPE, 1),
    senderName1: process.env.BEX_SENDER_NAME1 || "",
    senderName2: process.env.BEX_SENDER_NAME2 || "",
    senderAdressType: toInteger(process.env.BEX_SENDER_ADRESS_TYPE, 1),
    senderMunicipalites: toInteger(process.env.BEX_SENDER_MUNICIPALITES, 0),
    senderPlace: process.env.BEX_SENDER_PLACE || "",
    senderStreet: process.env.BEX_SENDER_STREET || "",
    senderHouseNumber: toInteger(process.env.BEX_SENDER_HOUSE_NUMBER, 0),
    senderApartment: process.env.BEX_SENDER_APARTMENT || "",
    senderPhone: normalizePhone(process.env.BEX_SENDER_PHONE || ""),
    senderContactPerson: process.env.BEX_SENDER_CONTACT_PERSON || "",
    senderComment: process.env.BEX_SENDER_COMMENT || "",
    senderAccountNumber: normalizeAccountNumber(
      process.env.BEX_SENDER_ACCOUNT_NUMBER,
    ),
    deliveryFee: toNumber(process.env.BEX_DELIVERY_FEE, 480),
    freeDeliveryThreshold: toNumber(process.env.BEX_FREE_DELIVERY_THRESHOLD, 6000),
    shipmentWeight: toNumber(process.env.BEX_SHIPMENT_WEIGHT, 0.04),
    totalPackages: toInteger(process.env.BEX_TOTAL_PACKAGES, 1),
    serviceSpeed: toInteger(process.env.BEX_SERVICE_SPEED, 1),
    shipmentType: toInteger(process.env.BEX_SHIPMENT_TYPE, 1),
    shipmentCategory: toInteger(process.env.BEX_SHIPMENT_CATEGORY, 0),
    shipmentContents: toInteger(process.env.BEX_SHIPMENT_CONTENTS, 0),
    payType: toInteger(process.env.BEX_PAY_TYPE, BEX_SENDER_CASH_PAY_TYPE),
    insuranceAmount: toNumber(process.env.BEX_INSURANCE_AMOUNT, 0),
    payToSenderViaAccount: toBoolean(
      process.env.BEX_PAY_TO_SENDER_VIA_ACCOUNT,
      true,
    ),
    useResolvedAddressIds: toBoolean(process.env.BEX_USE_RESOLVED_ADDRESS_IDS, false),
    senderPreNotification: toInteger(process.env.BEX_SENDER_PRE_NOTIFICATION, 0),
    receiverPreNotification: toInteger(
      process.env.BEX_RECEIVER_PRE_NOTIFICATION,
      0,
    ),
    pickupTimeFrom: process.env.BEX_PICKUP_TIME_FROM || "",
    pickupTimeTo: process.env.BEX_PICKUP_TIME_TO || "",
    deliveryTimeFrom: process.env.BEX_DELIVERY_TIME_FROM || "",
    deliveryTimeTo: process.env.BEX_DELIVERY_TIME_TO || "",
    labelPageSize: toInteger(process.env.BEX_LABEL_PAGE_SIZE, 6),
    lang: toInteger(process.env.BEX_LANG, 1),
  };
}

export function getMissingBexConfig(config = getBexConfig(), payToSender = 0) {
  const missing = [];

  if (!config.authToken) missing.push("BEX_AUTH_TOKEN");
  if (config.senderUseClientId && !config.clientId) missing.push("BEX_CLIENT_ID");
  if (!config.senderPhone) missing.push("BEX_SENDER_PHONE");
  if (!config.senderUseClientId) {
    if (!config.senderName1) missing.push("BEX_SENDER_NAME1");
    if (!config.senderPlace) missing.push("BEX_SENDER_PLACE");
    if (!config.senderStreet) missing.push("BEX_SENDER_STREET");
    if (!config.senderHouseNumber) missing.push("BEX_SENDER_HOUSE_NUMBER");
  }
  if (!config.shipmentCategory) missing.push("BEX_SHIPMENT_CATEGORY");
  if (!config.shipmentContents) missing.push("BEX_SHIPMENT_CONTENTS");
  if (payToSender > 0 && !config.senderAccountNumber) {
    missing.push("BEX_SENDER_ACCOUNT_NUMBER");
  }

  return missing;
}

export function getBexPaymentConfigErrors(config = getBexConfig()) {
  if (config.payType === BEX_SENDER_CASH_PAY_TYPE) return [];

  return [
    "BEX_PAY_TYPE mora biti 1 da bi posiljalac placao Bex postarinu pri predaji. Otkup od kupca se i dalje salje kroz payToSender.",
  ];
}

export function getBexPaymentSummary(order, config = getBexConfig()) {
  const orderTotal = Number(order.total) || 0;
  const deliveryFee =
    orderTotal > config.freeDeliveryThreshold ? 0 : config.deliveryFee;
  const collectionAmount = Math.round(orderTotal + deliveryFee);

  return {
    orderTotal,
    deliveryFee,
    collectionAmount,
    freeDeliveryThreshold: config.freeDeliveryThreshold,
    payType: config.payType,
    senderPaysDelivery: config.payType === BEX_SENDER_CASH_PAY_TYPE,
  };
}

export function buildBexShipmentPayload(order, config = getBexConfig()) {
  const recipientName = normalizeSpaces(order.name);
  const { firstName, lastName } = splitRecipientName(recipientName);
  const address = parseStreetAddress(order.streetAddress);
  const paymentSummary = getBexPaymentSummary(order, config);
  const payToSender = paymentSummary.collectionAmount;
  const productsSummary = orderProductsSummary(order.products);
  const senderTask = config.senderUseClientId
    ? {
        type: 1,
        nameType: 3,
        name1: String(config.clientId),
        name2: "",
        taxId: "",
        adressType: 1,
        municipalites: 0,
        place: "",
        street: "",
        houseNumber: 0,
        apartment: "",
        contactPerson: normalizeSpaces(config.senderContactPerson),
        phone: config.senderPhone,
        date: "",
        timeFrom: "",
        timeTo: "",
        preNotification: config.senderPreNotification,
        comment: config.senderComment,
        parcelShop: 0,
      }
    : {
        type: 1,
        nameType: config.senderNameType,
        name1: normalizeSpaces(config.senderName1),
        name2: normalizeSpaces(config.senderName2),
        taxId: "",
        adressType: config.senderAdressType,
        municipalites: config.senderMunicipalites,
        place:
          config.senderAdressType === 3
            ? toInteger(config.senderPlace, 0)
            : normalizeSpaces(config.senderPlace),
        street:
          config.senderAdressType === 3
            ? toInteger(config.senderStreet, 0)
            : normalizeSpaces(config.senderStreet),
        houseNumber: config.senderHouseNumber,
        apartment: normalizeSpaces(config.senderApartment),
        contactPerson: normalizeSpaces(config.senderContactPerson),
        phone: config.senderPhone,
        comment: config.senderComment,
        date: "",
        timeFrom: "",
        timeTo: "",
        preNotification: config.senderPreNotification,
        parcelShop: 0,
      };

  return {
    shipmentId: 0,
    serviceSpeed: config.serviceSpeed,
    shipmentType: config.shipmentType,
    shipmentCategory: config.shipmentCategory,
    ...getShipmentWeightFields(config),
    totalPackages: config.totalPackages,
    shipmentContents: config.shipmentContents,
    commentPublic: productsSummary,
    commentPrivate: `Order ${order._id}`,
    personalDelivery: false,
    returnSignedInvoices: false,
    returnSignedConfirmation: false,
    returnPackage: false,
    payType: config.payType,
    insuranceAmount: config.insuranceAmount,
    payToSender,
    sendersAccountNumber: config.senderAccountNumber,
    bankTransferComment: "",
    tasks: [
      senderTask,
      {
        type: 2,
        nameType: 1,
        name1: lastName || firstName,
        name2: lastName ? firstName : "",
        taxId: "",
        adressType: 1,
        municipalites: 0,
        place: normalizeSpaces(order.city),
        street: address.street,
        houseNumber: address.houseNumber,
        apartment: address.apartment,
        contactPerson: recipientName,
        phone: normalizePhone(order.phoneNumber || ""),
        preNotification: config.receiverPreNotification,
        comment: "",
        parcelShop: 0,
      },
    ],
  };
}

function getSettlementCandidates(settlements = [], order) {
  const city = normalizeSearchValue(order.city);
  const postalCode = normalizeSpaces(order.postalCode);
  const candidates = settlements.filter((settlement) => {
    if (postalCode && String(settlement.zip || "") === postalCode) return true;

    const settlementName = normalizeSearchValue(settlement.name);
    return city && (settlementName === city || settlementName.includes(city));
  });

  return candidates.sort((a, b) => {
    const aName = normalizeSearchValue(a.name);
    const bName = normalizeSearchValue(b.name);
    const aExactCity = city && aName === city ? 1 : 0;
    const bExactCity = city && bName === city ? 1 : 0;
    const aZip = postalCode && String(a.zip || "") === postalCode ? 1 : 0;
    const bZip = postalCode && String(b.zip || "") === postalCode ? 1 : 0;

    return bExactCity - aExactCity || bZip - aZip;
  });
}

function findBestStreet(streets = [], streetName) {
  const normalizedStreet = normalizeSearchValue(streetName);

  return (
    streets.find((street) => normalizeSearchValue(street.name) === normalizedStreet) ||
    streets.find((street) => normalizeSearchValue(street.oldName) === normalizedStreet) ||
    streets.find((street) =>
      normalizeSearchValue(street.name).includes(normalizedStreet),
    ) ||
    null
  );
}

function getStreetSuggestions(streets = [], streetName) {
  const normalizedStreet = normalizeSearchValue(streetName);
  const normalizedWords = normalizedStreet.split(/\s+/).filter((word) => word.length > 1);

  return streets
    .map((street) => {
      const normalizedName = normalizeSearchValue(street.name);
      const normalizedOldName = normalizeSearchValue(street.oldName);
      const score =
        (normalizedName.includes(normalizedStreet) ? 6 : 0) +
        (normalizedStreet.includes(normalizedName) ? 5 : 0) +
        (normalizedOldName && normalizedOldName.includes(normalizedStreet) ? 4 : 0) +
        normalizedWords.reduce(
          (sum, word) =>
            sum +
            (normalizedName.includes(word) || normalizedOldName.includes(word)
              ? 1
              : 0),
          0,
        );

      return { street, score };
    })
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ street }) => street);
}

async function bexAddressRequest(path, config = getBexConfig()) {
  const response = await fetch(`${config.addressesBaseUrl}${path}`, {
    headers: {
      Accept: "*/*",
      "Content-Type": "application/json",
      "X-Auth-Token": config.authToken,
      ...(config.clientId ? { "X-Client-ID": String(config.clientId) } : {}),
    },
  });

  const data = await parseBexResponse(response);
  if (!response.ok) {
    const message =
      typeof data === "string" ? data : data?.message || data?.err || "Bex address API error";
    throw new Error(message);
  }

  return data;
}

async function getCachedBexAddressData(path, config = getBexConfig()) {
  const cacheKey = `${config.addressesBaseUrl}|${path}`;
  const cached = bexAddressCache.get(cacheKey);

  if (cached && Date.now() - cached.createdAt < BEX_ADDRESS_CACHE_TTL_MS) {
    return cached.data;
  }

  const data = await bexAddressRequest(path, config);
  bexAddressCache.set(cacheKey, {
    createdAt: Date.now(),
    data,
  });

  return data;
}

export async function resolveBexReceiverAddress(order, config = getBexConfig()) {
  const parsedAddress = parseStreetAddress(order.streetAddress);
  const resolution = {
    used: false,
    settlement: null,
    street: null,
    streetSuggestions: [],
    error: "",
  };

  try {
    const settlements = await getCachedBexAddressData(
      "/Settlements?municipalityId=0",
      config,
    );
    const settlementCandidates = getSettlementCandidates(settlements, order);
    const fallbackSettlement = settlementCandidates[0] || null;

    if (!fallbackSettlement?.id) {
      return {
        ...resolution,
        error: "Bex nije nasao mesto za postanski broj/grad porudzbine.",
      };
    }

    for (const settlement of settlementCandidates.slice(0, 20)) {
      const streets = await getCachedBexAddressData(
        `/Streets?settlementId=${encodeURIComponent(settlement.id)}`,
        config,
      );
      const street = findBestStreet(streets, parsedAddress.street);

      if (street?.id) {
        return {
          used: true,
          settlement,
          street,
          streetSuggestions: [],
          error: "",
        };
      }

      if (settlement.id === fallbackSettlement.id) {
        resolution.streetSuggestions = getStreetSuggestions(
          streets,
          parsedAddress.street,
        );
      }
    }

    return {
      ...resolution,
      settlement: fallbackSettlement,
      error: "Bex nije nasao ulicu za mesto iz porudzbine.",
    };
  } catch (error) {
    return {
      ...resolution,
      error: error.message,
    };
  }
}

export async function buildResolvedBexShipmentPayload(order, config = getBexConfig()) {
  const payload = buildBexShipmentPayload(order, config);
  const addressResolution = await resolveBexReceiverAddress(order, config);

  if (addressResolution.used) {
    const receiverTask = payload.tasks[1];
    receiverTask.municipalites = 0;

    if (config.useResolvedAddressIds) {
      receiverTask.adressType = 3;
      receiverTask.place = Number(addressResolution.settlement.id);
      receiverTask.street = Number(addressResolution.street.id);
    } else {
      receiverTask.adressType = 1;
      receiverTask.place = normalizeSpaces(addressResolution.settlement.name);
      receiverTask.street = normalizeSpaces(addressResolution.street.name);
    }
  }

  return {
    payload,
    addressResolution,
  };
}

export function buildBexPostShipmentsRequest(shipmentPayload, config = getBexConfig()) {
  return {
    shipmentslist: [
      {
        ...shipmentPayload,
        payToSenderViaAccount: shouldPayToSenderViaAccount(
          shipmentPayload,
          config,
        ),
      },
    ],
  };
}

export function buildBexPostShipmentsHttpOptions(requestPayload, config = getBexConfig()) {
  if (config.postShipmentsBodyFormat === "form-request") {
    const body = new URLSearchParams();
    body.set("request", JSON.stringify(requestPayload));

    return {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    };
  }

  return {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestPayload),
  };
}

async function parseBexResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();
  const trimmed = text.trim();

  if (
    contentType.includes("application/json") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[")
  ) {
    try {
      return JSON.parse(trimmed);
    } catch (error) {
      return text;
    }
  }

  return text;
}

export async function bexRequest(path, options = {}) {
  const config = getBexConfig();
  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    ...options,
    headers: {
      Accept: "*/*",
      "Content-Type": "application/json",
      "X-Auth-Token": config.authToken,
      ...(options.headers || {}),
    },
  });
  const data = await parseBexResponse(response);

  if (!response.ok) {
    const message =
      typeof data === "string" ? data : data?.message || data?.err || "Bex API error";
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export async function bexShipmentsRequest(path, options = {}) {
  const config = getBexConfig();
  const response = await fetch(`${config.shipmentsBaseUrl}${path}`, {
    ...options,
    headers: {
      Accept: "*/*",
      "Content-Type": "application/json",
      "X-Auth-Token": config.authToken,
      ...(options.headers || {}),
    },
  });
  const data = await parseBexResponse(response);

  if (!response.ok) {
    const message =
      typeof data === "string" ? data : data?.message || data?.err || "Bex API error";
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export async function bexRawRequest(path, options = {}) {
  const config = getBexConfig();
  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    ...options,
    headers: {
      Accept: "*/*",
      "X-Auth-Token": config.authToken,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Bex API error");
  }

  return response;
}

export function extractCreatedShipment(bexResponse) {
  const result =
    bexResponse?.shipmentsResultList?.[0] ||
    bexResponse?.root?.shipmentsResultList?.[0] ||
    bexResponse?.[0];

  if (!result) {
    throw new Error("Bex response does not contain shipment result.");
  }

  if (result.isSuccessful === false || result.state === false) {
    throw new Error(result.errorMessage || result.err || "Bex shipment was not created.");
  }

  const shipmentId = result.shipmentId || result.trackingValue;
  if (!shipmentId) {
    throw new Error("Bex response does not contain shipmentId.");
  }

  return {
    shipmentId,
    trackingValue: String(result.trackingValue || shipmentId),
    shipmentStatus: result.shipmentStatus || result.status || null,
  };
}

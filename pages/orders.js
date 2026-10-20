import Layout from "@/components/Layout";
import { useCallback, useEffect, useRef, useState } from "react";
import OrderDetailsModal from "@/components/OrderDetailsModal";
import styles from "@/styles/orders.module.css";
import Swal from "sweetalert2";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "./api/auth/[...nextauth]";
import { isDevAdminRequest } from "@/lib/devAuth";
import Link from "next/link";

function serializeForPage(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value && typeof value === "object") {
    if (typeof value.toHexString === "function") {
      return value.toString();
    }

    if (Array.isArray(value)) {
      return value.map(serializeForPage);
    }

    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        key,
        serializeForPage(nestedValue),
      ]),
    );
  }

  return value;
}

function getBexShipmentId(order) {
  return (
    order.bex?.trackingValue ||
    order.bexTrackingValue ||
    order.bex?.shipmentId ||
    order.bexShipmentId ||
    ""
  );
}

function getBexBadge(order) {
  const shipmentId = getBexShipmentId(order);
  const statusName = order.bex?.currentStatusName || "";

  if (order.bex?.cancelledAt || statusName.toLowerCase().includes("storn")) {
    return {
      label: "Stornirano",
      detail: shipmentId,
      variant: "cancelled",
    };
  }

  if (!shipmentId) {
    return {
      label: "Nije kreirano",
      detail: "",
      variant: "empty",
    };
  }

  const normalizedStatus = statusName.toLowerCase();
  let variant = "created";

  if (
    normalizedStatus.includes("ispor") ||
    normalizedStatus.includes("delivered")
  ) {
    variant = "delivered";
  } else if (
    normalizedStatus.includes("gres") ||
    normalizedStatus.includes("vracen") ||
    normalizedStatus.includes("problem")
  ) {
    variant = "problem";
  } else if (normalizedStatus.includes("evident")) {
    variant = "recorded";
  }

  return {
    label: statusName || "Kreirano",
    detail: shipmentId,
    variant,
  };
}

const BEX_FILTERS = [
  { key: "all", label: "Sve" },
  { key: "not_created", label: "Nije kreirano" },
  { key: "active", label: "Aktivne" },
  { key: "recorded", label: "Evidentirano" },
  { key: "delivered", label: "Isporuceno" },
  { key: "problem", label: "Problem" },
  { key: "cancelled", label: "Stornirano" },
];

const DEFAULT_BEX_ORDERS_START_DATE = "2026-08-07T22:00:00.000Z";

function shouldAutoRefreshStatus(order) {
  const shipmentId = getBexShipmentId(order);
  if (!shipmentId) return false;

  const statusName = String(order.bex?.currentStatusName || "").toLowerCase();
  if (
    order.bex?.cancelledAt ||
    statusName.includes("storn") ||
    statusName.includes("ispor") ||
    statusName.includes("delivered")
  ) {
    return false;
  }

  const checkedAt = order.bex?.statusCheckedAt
    ? new Date(order.bex.statusCheckedAt)
    : null;
  if (!checkedAt || Number.isNaN(checkedAt.getTime())) return true;

  return Date.now() - checkedAt.getTime() > 30 * 60 * 1000;
}

function canBulkCreateBex(order, bexOrdersStartDate) {
  const createdAt = order?.createdAt ? new Date(order.createdAt) : null;
  const scopeStart = new Date(bexOrdersStartDate || DEFAULT_BEX_ORDERS_START_DATE);
  const isInBexScope =
    createdAt &&
    !Number.isNaN(createdAt.getTime()) &&
    !Number.isNaN(scopeStart.getTime()) &&
    createdAt >= scopeStart;

  return isInBexScope && !getBexShipmentId(order);
}

function getBexOrdersStartDate(value = process.env.BEX_ORDERS_START_DATE) {
  const configuredDate = value
    ? new Date(value)
    : null;

  if (configuredDate && !Number.isNaN(configuredDate.getTime())) {
    return configuredDate;
  }

  return new Date(DEFAULT_BEX_ORDERS_START_DATE);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

async function readJsonResponse(response) {
  const text = await response.text();

  try {
    return text ? JSON.parse(text) : {};
  } catch (error) {
    return {
      message:
        text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() ||
        `HTTP ${response.status}`,
    };
  }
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

export default function OrdersPage({ ordersData, totalOrders, bexOrdersStartDate }) {
  const [orders, setOrders] = useState(ordersData);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalOrdersCount, setTotalOrdersCount] = useState(totalOrders);
  const [bexFilter, setBexFilter] = useState("all");
  const [bexStatusLoading, setBexStatusLoading] = useState(false);
  const [bexStatusMessage, setBexStatusMessage] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [bulkCreateLoading, setBulkCreateLoading] = useState(false);
  const lastAutoRefreshKey = useRef("");
  const itemsPerPage = 10;

  const fetchOrders = useCallback(async (page) => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(itemsPerPage),
        bexStatus: bexFilter,
      });
      const res = await fetch(`/api/orders?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders);
        setTotalOrdersCount(data.total);
        setSelectedOrderIds([]);
      } else {
        console.error(
          "Greška prilikom dohvaćanja narudžbina:",
          await res.text(),
        );
      }
    } catch (error) {
      console.error("Greška prilikom fetch funkcije:", error);
    }
  }, [bexFilter]);

  const refreshBexStatuses = useCallback(async (orderIds, force = true) => {
    if (!orderIds.length) return;

    setBexStatusLoading(true);
    setBexStatusMessage(force ? "Osvezavam Bex statuse..." : "");

    try {
      const res = await fetch("/api/orders/bex-statuses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ orderIds, force }),
      });
      const data = await readJsonResponse(res);

      if (!res.ok && res.status !== 207) {
        throw new Error(data.message || "Bex status refresh failed");
      }

      if (data.updatedOrders?.length) {
        setOrders((prevOrders) =>
          prevOrders.map((order) => {
            const updatedOrder = data.updatedOrders.find(
              (item) => item._id === order._id,
            );
            return updatedOrder || order;
          }),
        );
        setSelectedOrder((currentOrder) => {
          if (!currentOrder) return currentOrder;

          return (
            data.updatedOrders.find((item) => item._id === currentOrder._id) ||
            currentOrder
          );
        });
      }

      if (force) {
        const updatedCount = data.updatedOrders?.length || 0;
        const errorCount = data.errors?.length || 0;
        setBexStatusMessage(
          errorCount
            ? `Osvezeno ${updatedCount}, greske ${errorCount}.`
            : `Osvezeno ${updatedCount} Bex statusa.`,
        );
      }
    } catch (error) {
      if (force) {
        setBexStatusMessage(error.message);
      }
      console.error("Bex status refresh error:", error);
    } finally {
      setBexStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders(currentPage);
  }, [currentPage, fetchOrders]);

  useEffect(() => {
    const refreshableIds = orders
      .filter(shouldAutoRefreshStatus)
      .map((order) => order._id);
    const refreshKey = `${currentPage}:${bexFilter}:${refreshableIds.join(",")}`;

    if (!refreshableIds.length || lastAutoRefreshKey.current === refreshKey) {
      return;
    }

    lastAutoRefreshKey.current = refreshKey;
    refreshBexStatuses(refreshableIds, false);
  }, [orders, currentPage, bexFilter, refreshBexStatuses]);

  function handleManualBexStatusRefresh() {
    const refreshableIds = orders
      .filter((order) => getBexShipmentId(order))
      .map((order) => order._id);

    refreshBexStatuses(refreshableIds, true);
  }

  function handleBexFilterChange(nextFilter) {
    setBexStatusMessage("");
    setBexFilter(nextFilter);
    setCurrentPage(1);
  }

  function toggleOrderSelection(orderId) {
    setSelectedOrderIds((currentIds) =>
      currentIds.includes(orderId)
        ? currentIds.filter((id) => id !== orderId)
        : [...currentIds, orderId],
    );
  }

  function toggleAllEligibleOrders() {
    const eligibleIds = orders
      .filter((order) => canBulkCreateBex(order, bexOrdersStartDate))
      .map((order) => order._id);
    const allSelected = eligibleIds.every((id) => selectedOrderIds.includes(id));

    setSelectedOrderIds(allSelected ? [] : eligibleIds);
  }

  async function handleBulkCreateBex() {
    if (!selectedOrderIds.length) return;

    const result = await Swal.fire({
      title: "Kreirati Bex posiljke?",
      text: `Izabrano porudzbina: ${selectedOrderIds.length}. Sistem ce preskociti one koje imaju problem sa adresom ili vec imaju Bex broj.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Kreiraj",
      cancelButtonText: "Otkazi",
    });

    if (!result.isConfirmed) return;

    setBulkCreateLoading(true);
    try {
      const res = await fetch("/api/orders/bex-create-bulk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ orderIds: selectedOrderIds }),
      });
      const data = await readJsonResponse(res);

      const hasBatchResult =
        Array.isArray(data.created) ||
        Array.isArray(data.skipped) ||
        Array.isArray(data.errors);

      if (!res.ok && res.status !== 207 && !hasBatchResult) {
        throw new Error(data.message || "Bex bulk create failed");
      }

      if (data.updatedOrders?.length) {
        setOrders((prevOrders) =>
          prevOrders.map((order) => {
            const updatedOrder = data.updatedOrders.find(
              (item) => item._id === order._id,
            );
            return updatedOrder || order;
          }),
        );
        setSelectedOrder((currentOrder) => {
          if (!currentOrder) return currentOrder;

          return (
            data.updatedOrders.find((item) => item._id === currentOrder._id) ||
            currentOrder
          );
        });
      }

      setSelectedOrderIds([]);

      const createdHtml = data.created?.length
        ? `<hr style="margin:12px 0"><div style="text-align:left"><strong>Kreirano</strong>${data.created
            .map(
              (item) =>
                `<p style="margin:6px 0 0"><strong>${escapeHtml(
                  item.orderLabel || item.orderId,
                )}</strong><br>Bex broj: ${escapeHtml(
                  item.trackingValue || item.shipmentId,
                )}</p>`,
            )
            .join("")}</div>`
        : "";
      const skippedHtml = data.skipped?.length
        ? `<hr style="margin:12px 0"><div style="text-align:left;max-height:180px;overflow:auto"><strong>Preskoceno</strong>${data.skipped
            .map(
              (item) =>
                `<p style="margin:6px 0 0"><strong>${escapeHtml(
                  item.orderLabel || item.orderId,
                )}</strong><br>${escapeHtml(item.reason)}</p>`,
            )
            .join("")}</div>`
        : "";
      const errorsHtml = data.errors?.length
        ? `<hr style="margin:12px 0"><div style="text-align:left;max-height:180px;overflow:auto"><strong>Greske</strong>${data.errors
            .map(
              (item) =>
                `<p style="margin:6px 0 0"><strong>${escapeHtml(
                  item.orderLabel || item.orderId,
                )}</strong><br>${escapeHtml(item.reason)}</p>`,
            )
            .join("")}</div>`
        : "";

      await Swal.fire({
        title: "Bex masovno kreiranje",
        html: `
          <p>Kreirano: <strong>${data.created?.length || 0}</strong></p>
          <p>Preskoceno: <strong>${data.skipped?.length || 0}</strong></p>
          <p>Greske: <strong>${data.errors?.length || 0}</strong></p>
          ${createdHtml}
          ${skippedHtml}
          ${errorsHtml}
        `,
        icon: data.errors?.length ? "warning" : "success",
        width: 680,
        confirmButtonText: "OK",
      });
    } catch (error) {
      Swal.fire("Bex greska", error.message, "error");
    } finally {
      setBulkCreateLoading(false);
    }
  }

  function openOrderDetails(order) {
    setSelectedOrder(order);
  }

  function closeOrderDetails() {
    setSelectedOrder(null);
  }

  function handleDelete(orderId) {
    setOrders((prevOrders) =>
      prevOrders.filter((order) => order._id !== orderId),
    );
  }

  function handleBexUpdate(updatedOrder) {
    setSelectedOrder(updatedOrder);
    setOrders((prevOrders) =>
      prevOrders.map((order) =>
        order._id === updatedOrder._id ? updatedOrder : order,
      ),
    );
  }

  const totalPages = Math.max(1, Math.ceil(totalOrdersCount / itemsPerPage));
  const hasRefreshableOrders = orders.some((order) => getBexShipmentId(order));
  const eligibleBulkOrders = orders.filter((order) =>
    canBulkCreateBex(order, bexOrdersStartDate),
  );
  const allEligibleSelected =
    eligibleBulkOrders.length > 0 &&
    eligibleBulkOrders.every((order) => selectedOrderIds.includes(order._id));

  return (
    <Layout>
      <div className={styles.ordersHeader}>
        <div>
          <h1>Narudzbine</h1>
          <p>{totalOrdersCount} prikazanih po izabranom filteru</p>
        </div>
        <div className={styles.ordersHeaderActions}>
          <Link href="/sales" className={styles.refreshStatusesButton}>Prodaja / Excel</Link>
          <button
            className={styles.refreshStatusesButton}
            onClick={handleBulkCreateBex}
            disabled={bulkCreateLoading || selectedOrderIds.length === 0}
          >
            {bulkCreateLoading
              ? "Kreiram..."
              : `Kreiraj Bex (${selectedOrderIds.length})`}
          </button>
          <button
            className={styles.refreshStatusesButton}
            onClick={handleManualBexStatusRefresh}
            disabled={bexStatusLoading || !hasRefreshableOrders}
          >
            {bexStatusLoading ? "Osvezavam..." : "Osvezi Bex statuse"}
          </button>
        </div>
      </div>

      <div className={styles.ordersToolbar}>
        <div className={styles.bexFilters} aria-label="Bex status filteri">
          {BEX_FILTERS.map((filter) => (
            <button
              key={filter.key}
              className={filter.key === bexFilter ? styles.activeFilter : ""}
              onClick={() => handleBexFilterChange(filter.key)}
            >
              {filter.label}
            </button>
          ))}
        </div>
        {bexStatusMessage && (
          <span className={styles.statusRefreshMessage}>{bexStatusMessage}</span>
        )}
      </div>
      {orders.length === 0 ? (
        <p>Nema narudzbina za ovaj filter.</p>
      ) : (
        <>
          <table className={styles.ordersTable}>
            <thead>
              <tr>
                <td>
                  <input
                    type="checkbox"
                    checked={allEligibleSelected}
                    disabled={eligibleBulkOrders.length === 0 || bulkCreateLoading}
                    onChange={toggleAllEligibleOrders}
                    aria-label="Izaberi sve porudzbine za Bex"
                  />
                </td>
                <td>Ime</td>
                <td>Email</td>
                <td>Grad</td>
                <td>Adresa</td>
                <td>Bex</td>
                <td>Datum</td>
                <td>Akcije</td>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const bexBadge = getBexBadge(order);
                const canSelectOrder = canBulkCreateBex(
                  order,
                  bexOrdersStartDate,
                );

                return (
                  <tr key={order._id}>
                    <td data-label="Bex izbor">
                      <input
                        type="checkbox"
                        checked={selectedOrderIds.includes(order._id)}
                        disabled={!canSelectOrder || bulkCreateLoading}
                        onChange={() => toggleOrderSelection(order._id)}
                        aria-label={`Izaberi ${order.name} za Bex`}
                      />
                    </td>
                    <td data-label="Ime">{order.name}</td>
                    <td data-label="Email">{order.email}</td>
                    <td data-label="Grad">{order.city}</td>
                    <td data-label="Adresa">{order.streetAddress}</td>
                    <td data-label="Bex">
                      <span
                        className={`${styles.bexBadge} ${
                          styles[`bexBadge${bexBadge.variant}`]
                        }`}
                      >
                        <span>{bexBadge.label}</span>
                        {bexBadge.detail && <small>{bexBadge.detail}</small>}
                      </span>
                    </td>
                    <td data-label="Datum">
                      {new Date(order.createdAt).toLocaleDateString()}
                    </td>
                    <td data-label="Akcije" className={styles.ordersTableActions}>
                      <button
                        className={styles.btnDefault}
                        onClick={() => openOrderDetails(order)}
                      >
                        Detalji
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className={styles.pagination}>
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((prev) => prev - 1)}
            >
              Prethodna
            </button>
            <span>
              Strana {currentPage} od {totalPages}
            </span>
            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((prev) => prev + 1)}
            >
              Sledeća
            </button>
          </div>
        </>
      )}
      <OrderDetailsModal
        order={selectedOrder}
        onClose={closeOrderDetails}
        onDelete={handleDelete}
        onBexUpdate={handleBexUpdate}
      />
    </Layout>
  );
}

export async function getServerSideProps(context) {
  const { page = 1, limit = 10, bexStatus = "all" } = context.query;
  const session = await getServerSession(context.req, context.res, authOptions);

  if (session?.user?.role !== "admin" && !isDevAdminRequest(context.req)) {
    return {
      redirect: {
        destination: "/",
        permanent: false,
      },
    };
  }

  try {
    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const skip = (pageNumber - 1) * limitNumber;
    const client = await clientPromise;
    const db = client.db();
    const filter = getBexStatusFilter(bexStatus);
    const total = await db.collection("orders").countDocuments(filter);
    const orders = await db
      .collection("orders")
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNumber)
      .toArray();

    return {
      props: {
        ordersData: orders.map((order) => ({
          ...serializeForPage(order),
        })),
        totalOrders: total,
        bexOrdersStartDate: getBexOrdersStartDate().toISOString(),
      },
    };
  } catch (error) {
    console.error("Greška u getServerSideProps za narudžbine:", error);
    return {
      props: {
        ordersData: [],
        totalOrders: 0,
        bexOrdersStartDate: getBexOrdersStartDate().toISOString(),
      },
    };
  }
}

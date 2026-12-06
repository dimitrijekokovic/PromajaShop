import React, { useEffect, useState } from "react";
import axios from "axios";
import Swal from "sweetalert2";

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function getAddressNumber(value = "") {
    const match = String(value).trim().match(/(\d+[a-zA-Z]?(?:\/[a-zA-Z0-9-]+)?)\s*$/);
    return match?.[1] || "";
}

function formatDate(value) {
    if (!value) return "";

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString();
}

function formatMoney(value) {
    return `${Number(value || 0).toLocaleString("sr-RS")} RSD`;
}

function getOrderStatusLabel(status = "") {
    const labels = {
        pending: "Na cekanju",
        ready_to_ship: "Spremno za slanje",
        in_transit: "U transportu",
        delivered: "Dostavljeno",
        returned: "Vraceno",
        cancelled: "Stornirano",
        cod_paid: "Otkup isplacen",
    };

    return labels[status] || status || "Na cekanju";
}

export default function OrderDetailsModal({
    order,
    onClose,
    onDelete,
    onBexUpdate,
}) {
    const [bexLoading, setBexLoading] = useState(false);
    const [isEditingAddress, setIsEditingAddress] = useState(false);
    const [deliveryDraft, setDeliveryDraft] = useState({
        name: "",
        phoneNumber: "",
        email: "",
        city: "",
        postalCode: "",
        streetAddress: "",
        country: "Srbija",
    });

    useEffect(() => {
        if (!order) return;

        setDeliveryDraft({
            name: order.name || "",
            phoneNumber: order.phoneNumber || "",
            email: order.email || "",
            city: order.city || "",
            postalCode: order.postalCode || "",
            streetAddress: order.streetAddress || "",
            country: order.country || "Srbija",
        });
        setIsEditingAddress(false);
    }, [order]);

    if (!order) return null;

    const bex = order.bex || {};
    const bexShipmentId = bex.shipmentId || order.bexShipmentId;
    const orderTotal = Number(order.total || 0);
    const freeDeliveryThreshold = Number(
        bex.freeDeliveryThreshold ??
            bex.lastPaymentSummary?.freeDeliveryThreshold ??
            6000,
    );
    const deliveryFee = Number(
        bex.deliveryFee ??
            bex.lastPaymentSummary?.deliveryFee ??
            (order.pricingVersion === 2 ? order.shippingCost : (orderTotal > freeDeliveryThreshold ? 0 : 480)),
    );
    const collectionAmount = Number(
        bex.collectionAmount ??
            bex.payToSender ??
            bex.lastPaymentSummary?.collectionAmount ??
            (order.pricingVersion === 2 ? order.totalWithShipping : orderTotal + deliveryFee),
    );
    const bexPayType = Number(
        bex.payType ?? bex.lastPaymentSummary?.payType ?? 1,
    );
    const senderPaysDelivery =
        bex.senderPaysDelivery ??
        bex.lastPaymentSummary?.senderPaysDelivery ??
        (bexPayType === 1);
    const deliveryChargeText =
        deliveryFee > 0
            ? `U otkup je dodat iznos dostave ${formatMoney(deliveryFee)}.`
            : "Dostava se ne dodaje u otkup prema obračunu porudžbine.";
    const senderPaymentText = senderPaysDelivery
        ? "Bex od kupca naplacuje otkup prikazan ovde; Bex postarinu placate vi pri predaji."
        : `Upozorenje: BEX_PAY_TYPE je ${bexPayType}, proveriti ko placa Bex postarinu pre kreiranja.`;
    const addressResolution = bex.lastAddressResolution || null;
    const addressIsConfirmed = addressResolution?.used === true;
    const addressIsRejected = addressResolution?.used === false;
    const streetSuggestions = addressResolution?.streetSuggestions || [];
    const suggestionSettlementText = addressResolution?.settlement
        ? [
            addressResolution.settlement.name,
            addressResolution.settlement.zip,
        ].filter(Boolean).join(" / ")
        : "";
    const createBexDisabled = bexLoading;
    const bexStatusText = bexShipmentId
        ? bex.currentStatusName || "Posiljka je kreirana."
        : "Posiljka jos nije kreirana.";
    const addressStatusText = addressIsConfirmed
        ? "Adresa potvrdjena u Bex adresaru."
        : addressIsRejected
            ? addressResolution.error || "Adresa nije potvrdjena u Bex adresaru."
            : "Adresa ce biti proverena automatski pre kreiranja.";
    const addressStatusClass = addressIsConfirmed
        ? "bex-status bex-status-success"
        : addressIsRejected
            ? "bex-status bex-status-error"
            : "bex-status bex-status-waiting";
    const bexServicePrice = Number(bex.totalPrice || 0);
    const bexPickupDate = formatDate(bex.pickUpDate);
    const bexDeliveryDate = formatDate(bex.deliveryDate);
    const bexLastUpdate = formatDate(bex.lastUpdate || bex.statusCheckedAt);
    const bexComplaint = bex.complaint || bex.shipmentDetails?.complaint || "";

    async function handleDelete() {
        const result = await Swal.fire({
            title: "Da li ste sigurni?",
            text: `Zelite da izbrisete narudzbinu "${order.name}"?`,
            icon: "warning",
            showCancelButton: true,
            confirmButtonColor: "#d33",
            cancelButtonColor: "#3085d6",
            confirmButtonText: "Da, izbrisi!",
            cancelButtonText: "Otkazi",
        });

        if (result.isConfirmed) {
            try {
                await axios.delete(`/api/orders?id=${order._id}`);
                if (onDelete) {
                    onDelete(order._id);
                }
                onClose();
                Swal.fire(
                    "Obrisano!",
                    "Narudzbina je uspesno izbrisana.",
                    "success",
                );
            } catch (err) {
                console.error("Greska prilikom brisanja narudzbine:", err);
                Swal.fire(
                    "Greska!",
                    "Doslo je do greske prilikom brisanja narudzbine.",
                    "error",
                );
            }
        }
    }

    function applyOrderUpdate(updatedOrder) {
        if (!onBexUpdate) return;
        onBexUpdate(updatedOrder);
    }

    function applyBexUpdate(bexData, baseOrder = order, orderPatch = {}) {
        if (!onBexUpdate) return;

        onBexUpdate({
            ...baseOrder,
            ...orderPatch,
            bex: {
                ...(baseOrder.bex || {}),
                ...bexData,
            },
            bexShipmentId: Object.prototype.hasOwnProperty.call(bexData, "shipmentId")
                ? bexData.shipmentId
                : baseOrder.bexShipmentId,
            bexTrackingValue: Object.prototype.hasOwnProperty.call(bexData, "trackingValue")
                ? bexData.trackingValue
                : baseOrder.bexTrackingValue,
        });
    }

    async function fetchBexPreview(baseOrder = order) {
        const { data } = await axios.post(`/api/orders/${order._id}/bex`, {
            preview: true,
        });

        applyBexUpdate(
            {
                lastPreviewRequest: data.payload?.request || null,
                lastAddressResolution: data.payload?.addressResolution || null,
                lastPaymentSummary: data.payload?.paymentSummary || null,
                lastPaymentConfigErrors: data.paymentConfigErrors || [],
                lastError: "",
                lastErrorAt: null,
                lastResponse: null,
            },
            baseOrder,
        );

        return data;
    }

    function updateDeliveryDraft(field, value) {
        setDeliveryDraft((current) => ({
            ...current,
            [field]: value,
        }));
    }

    async function handleSaveAndCheckAddress() {
        const requiredFields = [
            "name",
            "phoneNumber",
            "city",
            "postalCode",
            "streetAddress",
        ];
        const missingFields = requiredFields.filter(
            (field) => !String(deliveryDraft[field] || "").trim(),
        );

        if (missingFields.length) {
            Swal.fire(
                "Nedostaju podaci",
                "Popunite ime, telefon, grad, postanski broj i adresu.",
                "warning",
            );
            return;
        }

        setBexLoading(true);
        try {
            const { data } = await axios.put(`/api/orders?id=${order._id}`, {
                name: deliveryDraft.name,
                phoneNumber: deliveryDraft.phoneNumber,
                city: deliveryDraft.city,
                postalCode: deliveryDraft.postalCode,
                streetAddress: deliveryDraft.streetAddress,
                country: deliveryDraft.country || "Srbija",
            });
            const updatedOrder = data.order;
            applyOrderUpdate(updatedOrder);

            const previewData = await fetchBexPreview(updatedOrder);
            const previewAddressResolution =
                previewData.payload?.addressResolution || null;

            if (previewAddressResolution?.used) {
                setIsEditingAddress(false);
                Swal.fire(
                    "Adresa potvrdjena",
                    "Bex je pronasao mesto i ulicu za ovu porudzbinu.",
                    "success",
                );
            } else {
                Swal.fire(
                    "Bex adresa nije potvrdjena",
                    previewAddressResolution?.error ||
                        "Bex nije potvrdio adresu primaoca.",
                    "warning",
                );
            }
        } catch (err) {
            Swal.fire(
                "Greska",
                err.response?.data?.message || err.message,
                "error",
            );
        } finally {
            setBexLoading(false);
        }
    }

    function applyStreetSuggestion(streetName) {
        const number = getAddressNumber(deliveryDraft.streetAddress);
        updateDeliveryDraft(
            "streetAddress",
            number ? `${streetName} ${number}` : streetName,
        );
    }

    async function handleBexPreview() {
        setBexLoading(true);
        try {
            const data = await fetchBexPreview();
            const missing = data.missingConfig?.length
                ? `\n\nNedostaje u .env: ${data.missingConfig.join(", ")}`
                : "";

            await Swal.fire({
                title: "Bex preview",
                html: `<pre style="text-align:left;white-space:pre-wrap;max-height:420px;overflow:auto">${escapeHtml(JSON.stringify(data.payload, null, 2))}${escapeHtml(missing)}</pre>`,
                width: 760,
                confirmButtonText: "Zatvori",
            });
        } catch (err) {
            Swal.fire("Bex greska", err.response?.data?.message || err.message, "error");
        } finally {
            setBexLoading(false);
        }
    }

    async function handleCreateBexShipment() {
        setBexLoading(true);

        let previewData = null;
        let previewAddressResolution = addressResolution;
        try {
            previewData = await fetchBexPreview();
            previewAddressResolution = previewData.payload?.addressResolution || null;
        } catch (err) {
            setBexLoading(false);
            Swal.fire("Bex greska", err.response?.data?.message || err.message, "error");
            return;
        }

        if (!previewAddressResolution?.used) {
            setBexLoading(false);
            Swal.fire(
                "Bex adresa nije potvrdjena",
                previewAddressResolution?.error ||
                    "Bex nije potvrdio adresu primaoca. Ispravite adresu pre kreiranja posiljke.",
                "warning",
            );
            return;
        }

        const paymentConfigErrors = previewData.paymentConfigErrors || [];
        if (paymentConfigErrors.length) {
            setBexLoading(false);
            Swal.fire(
                "Bex placanje nije podeseno",
                paymentConfigErrors[0],
                "warning",
            );
            return;
        }
        const previewPaymentSummary = previewData.payload?.paymentSummary || {};
        const confirmCollectionAmount =
            previewPaymentSummary.collectionAmount ?? collectionAmount;
        const confirmOrderTotal = previewPaymentSummary.orderTotal ?? orderTotal;
        const confirmDeliveryFee = previewPaymentSummary.deliveryFee ?? deliveryFee;

        const result = await Swal.fire({
            title: "Kreirati Bex posiljku?",
            html: `
                <div style="text-align:left">
                    <p>Otkup od kupca: <strong>${formatMoney(confirmCollectionAmount)}</strong></p>
                    <p>Roba: <strong>${formatMoney(confirmOrderTotal)}</strong></p>
                    <p>Dodatak za dostavu u otkupu: <strong>${formatMoney(confirmDeliveryFee)}</strong></p>
                    <p>Bex postarinu placate vi pri predaji posiljke.</p>
                </div>
            `,
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Kreiraj",
            cancelButtonText: "Otkazi",
        });

        if (!result.isConfirmed) {
            setBexLoading(false);
            return;
        }

        try {
            const { data } = await axios.post(`/api/orders/${order._id}/bex`);
            applyBexUpdate(data.bex);
            Swal.fire(
                "Bex posiljka kreirana",
                `Broj posiljke: ${data.bex.trackingValue || data.bex.shipmentId}`,
                "success",
            );
        } catch (err) {
            const response = err.response?.data;
            const missing = response?.missingConfig?.length
                ? `\nNedostaje u .env: ${response.missingConfig.join(", ")}`
                : "";
            if (response?.bex) {
                applyBexUpdate(response.bex);
            }
            Swal.fire(
                "Bex greska",
                `${response?.message || err.message}${missing}`,
                "error",
            );
        } finally {
            setBexLoading(false);
        }
    }

    async function handleBexStatus() {
        if (!bexShipmentId) return;

        setBexLoading(true);
        try {
            const { data } = await axios.get(
                `/api/orders/${order._id}/bex?action=status`,
            );
            const latestStatus =
                data.currentStatus?.name ||
                data.status?.listShipmentHistory?.[0]?.statusName ||
                data.status?.listShipmentHistory?.[0]?.StatusName ||
                data.status?.eventPrediction ||
                "Status je osvezen.";

            applyBexUpdate(
                data.bex || {
                    statusResponse: data.status,
                    currentStatusName: data.currentStatus?.name || latestStatus,
                    currentStatusLocation: data.currentStatus?.location || "",
                    currentStatusAt: data.currentStatus?.time || null,
                    currentStatusRaw: data.currentStatus?.raw || null,
                    statusCheckedAt: new Date().toISOString(),
                },
                order,
                data.localStatus ? { status: data.localStatus } : {},
            );
            Swal.fire("Bex status", String(latestStatus), "info");
        } catch (err) {
            Swal.fire("Bex greska", err.response?.data?.message || err.message, "error");
        } finally {
            setBexLoading(false);
        }
    }

    async function handleCopyBexSupportEmail() {
        const supportPayload = {
            endpoint: bex.lastEndpoint || "https://api.bex.rs:62503/ship/api/Ship/postShipments",
            httpStatus: bex.lastHttpStatus || null,
            request: bex.lastPreviewRequest || null,
            addressResolution: bex.lastAddressResolution || null,
            response: bex.lastResponse || bex.lastError || null,
        };
        const body = [
            "Postovani Bex API tim,",
            "",
            "Pri pozivu postShipments za ugovor Batas Lazar dobijamo HTTP 400 sa porukom:",
            String(bex.lastResponse || bex.lastError || "Greska 6."),
            "",
            "Payload je validan JSON i salje se sa X-Auth-Token headerom. Token ne saljem u ovom mejlu.",
            "ClientID koji ste poslali za adresu je 332560.",
            "",
            "Vec smo probali sledece varijante:",
            "- root kljuc shipmentslist, JSON Content-Type",
            "- shipmentContents 20 (Lov i ribolov)",
            "- shipmentCategory 1 bez shipmentWeight polja",
            "- insuranceAmount 0",
            "- payType 1 (posiljalac gotovina), jer payType 6 trazi odobreno bezgotovinsko placanje",
            "- kupac placa otkup payToSender, a Bex postarinu placa posiljalac kroz payType 1",
            "- payToSenderViaAccount true jer se salje otkupna posiljka",
            "- posiljalac preko ClientID task-a i preko rucne adrese",
            "- primalac preko Bex ID adrese i preko kanonskog naziva mesta/ulice iz Bex adresara",
            "",
            "Molim vas proverite trace na vasoj strani i recite koje polje/ugovorno podesavanje izaziva Greska 6.",
            "",
            "Debug podaci:",
            JSON.stringify(supportPayload, null, 2),
        ].join("\n");

        try {
            await navigator.clipboard.writeText(body);
            Swal.fire(
                "Kopirano",
                "Bex email tekst je kopiran u clipboard.",
                "success",
            );
        } catch (err) {
            await Swal.fire({
                title: "Bex email tekst",
                html: `<pre style="text-align:left;white-space:pre-wrap;max-height:420px;overflow:auto">${escapeHtml(body)}</pre>`,
                width: 760,
                confirmButtonText: "Zatvori",
            });
        }
    }

    async function handleCancelBexShipment() {
        if (!bexShipmentId) return;

        const result = await Swal.fire({
            title: "Stornirati Bex posiljku?",
            text: `Ovo salje realan zahtev Bex-u za broj ${bex.trackingValue || bexShipmentId}.`,
            icon: "warning",
            showCancelButton: true,
            confirmButtonColor: "#d33",
            confirmButtonText: "Storniraj",
            cancelButtonText: "Otkazi",
        });

        if (!result.isConfirmed) return;

        setBexLoading(true);
        try {
            const { data } = await axios.delete(`/api/orders/${order._id}/bex`);
            applyBexUpdate(
                data.bex,
                order,
                data.status ? { status: data.status } : {},
            );
            Swal.fire("Stornirano", "Bex posiljka je stornirana.", "success");
        } catch (err) {
            Swal.fire("Bex greska", err.response?.data?.message || err.message, "error");
        } finally {
            setBexLoading(false);
        }
    }

    return (
        <div className="modal-overlay">
            <div className="modal-content">
                <h2>Detalji narudzbine</h2>
                <div className="order-detail-grid">
                    <div className="order-detail-item">
                        <span>Ime</span>
                        <strong>{deliveryDraft.name || order.name}</strong>
                    </div>
                    <div className="order-detail-item">
                        <span>Telefon</span>
                        <strong>{deliveryDraft.phoneNumber || order.phoneNumber}</strong>
                    </div>
                    <div className="order-detail-item order-detail-wide">
                        <span>Email</span>
                        <strong>{order.email}</strong>
                    </div>
                    <div className="order-detail-item">
                        <span>Grad</span>
                        <strong>{deliveryDraft.city || order.city}</strong>
                    </div>
                    <div className="order-detail-item">
                        <span>Postanski broj</span>
                        <strong>{deliveryDraft.postalCode || order.postalCode}</strong>
                    </div>
                    <div className="order-detail-item order-detail-wide">
                        <span>Adresa</span>
                        <strong>{deliveryDraft.streetAddress || order.streetAddress}</strong>
                    </div>
                    <div className="order-detail-item">
                        <span>Datum</span>
                        <strong>{new Date(order.createdAt).toLocaleString()}</strong>
                    </div>
                    <div className="order-detail-item">
                        <span>Ukupno</span>
                        <strong>{order.total} RSD</strong>
                        {order.pricingVersion === 2 && <div style={{ marginTop: 8, fontSize: 13 }}>
                            <p>Proizvodi pre popusta: {formatMoney(order.subtotal)}</p>
                            <p>Popust: −{formatMoney(order.discountAmount)} {order.coupon?.code || ""}</p>
                            <p>Poštarina: {formatMoney(order.shippingCost)}</p>
                            <p><b>Kupac plaća: {formatMoney(order.totalWithShipping)}</b></p>
                        </div>}
                    </div>
                    <div className="order-detail-item order-detail-wide">
                        <span>Status narudzbine</span>
                        <strong>{getOrderStatusLabel(order.status)}</strong>
                    </div>
                </div>

                <div className="order-products">
                    <span>Proizvodi</span>
                    <ul>
                        {order.products.map((product, index) => (
                            <li key={index}>
                                {product.name} <strong>x{product.quantity}</strong>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="bex-panel">
                    <div className="bex-panel-header">
                        <div>
                            <h3>Bex</h3>
                            <p>{bexStatusText}</p>
                        </div>
                        <div className="bex-total">
                            <span>Otkup od kupca</span>
                            <strong>{formatMoney(collectionAmount)}</strong>
                        </div>
                    </div>

                    <div className="bex-status-list">
                        <p
                            className={`bex-status ${
                                senderPaysDelivery
                                    ? "bex-status-success"
                                    : "bex-status-error"
                            }`}
                        >
                            {senderPaymentText}
                        </p>
                        <p className="bex-status bex-status-waiting">
                            Roba {formatMoney(orderTotal)}. {deliveryChargeText}
                        </p>
                        {bexShipmentId && (
                            <p className="bex-status bex-status-success">
                                Broj posiljke: {bex.trackingValue || bexShipmentId}
                            </p>
                        )}
                        {!bexShipmentId && (
                            <p className={addressStatusClass}>{addressStatusText}</p>
                        )}
                        {bex.lastError && (
                            <p className="bex-status bex-status-error">{bex.lastError}</p>
                        )}
                    </div>

                    {bexShipmentId && (
                        <div className="bex-details-grid">
                            {bex.stateName && (
                                <div>
                                    <span>Bex stanje</span>
                                    <strong>{bex.stateName}</strong>
                                </div>
                            )}
                            {bex.shipmentState && (
                                <div>
                                    <span>Sistemski status</span>
                                    <strong>{bex.shipmentState}</strong>
                                </div>
                            )}
                            {bexServicePrice > 0 && (
                                <div>
                                    <span>Cena usluge</span>
                                    <strong>{bexServicePrice} RSD</strong>
                                </div>
                            )}
                            {bex.payToSender > 0 && (
                                <div>
                                    <span>Otkup</span>
                                    <strong>
                                        {formatMoney(bex.payToSender)}
                                        {bex.codPaid ? " - isplacen" : ""}
                                    </strong>
                                </div>
                            )}
                            <div>
                                <span>Placanje Bex usluge</span>
                                <strong>
                                    {senderPaysDelivery
                                        ? "Posiljalac pri predaji"
                                        : `Proveriti payType ${bexPayType}`}
                                </strong>
                            </div>
                            {bexPickupDate && (
                                <div>
                                    <span>Preuzimanje</span>
                                    <strong>{bexPickupDate}</strong>
                                </div>
                            )}
                            {bexDeliveryDate && (
                                <div>
                                    <span>Dostava</span>
                                    <strong>{bexDeliveryDate}</strong>
                                </div>
                            )}
                            {bexLastUpdate && (
                                <div>
                                    <span>Azurirano</span>
                                    <strong>{bexLastUpdate}</strong>
                                </div>
                            )}
                            {bexComplaint && (
                                <div className="bex-details-wide">
                                    <span>Reklamacija</span>
                                    <strong>{bexComplaint}</strong>
                                </div>
                            )}
                        </div>
                    )}

                    {bex.lastError && (
                        <details className="bex-debug">
                            <summary>Tehnicki detalji</summary>
                            <pre>
                                {JSON.stringify(
                                    {
                                        httpStatus: bex.lastHttpStatus || null,
                                        request: bex.lastPreviewRequest || null,
                                        addressResolution: bex.lastAddressResolution || null,
                                        response: bex.lastResponse || null,
                                    },
                                    null,
                                    2,
                                )}
                            </pre>
                        </details>
                    )}

                    {isEditingAddress && !bexShipmentId && (
                        <div className="bex-address-editor">
                            <div className="bex-address-grid">
                                <label>
                                    Ime i prezime
                                    <input
                                        value={deliveryDraft.name}
                                        onChange={(event) =>
                                            updateDeliveryDraft("name", event.target.value)
                                        }
                                    />
                                </label>
                                <label>
                                    Telefon
                                    <input
                                        value={deliveryDraft.phoneNumber}
                                        onChange={(event) =>
                                            updateDeliveryDraft(
                                                "phoneNumber",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </label>
                                <label>
                                    Grad
                                    <input
                                        value={deliveryDraft.city}
                                        onChange={(event) =>
                                            updateDeliveryDraft("city", event.target.value)
                                        }
                                    />
                                </label>
                                <label>
                                    Postanski broj
                                    <input
                                        value={deliveryDraft.postalCode}
                                        onChange={(event) =>
                                            updateDeliveryDraft(
                                                "postalCode",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </label>
                                <label className="bex-address-wide">
                                    Adresa
                                    <input
                                        value={deliveryDraft.streetAddress}
                                        onChange={(event) =>
                                            updateDeliveryDraft(
                                                "streetAddress",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </label>
                            </div>

                            {streetSuggestions.length > 0 && (
                                <div className="bex-street-suggestions">
                                    <span>
                                        Predlozi iz Bex adresara
                                        {suggestionSettlementText ? (
                                            <small>{suggestionSettlementText}</small>
                                        ) : null}
                                    </span>
                                    <div>
                                        {streetSuggestions.map((street) => (
                                            <button
                                                key={street.id || street.name}
                                                type="button"
                                                onClick={() =>
                                                    applyStreetSuggestion(street.name)
                                                }
                                            >
                                                {street.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="bex-address-actions">
                                <button
                                    className="btn-default"
                                    onClick={handleSaveAndCheckAddress}
                                    disabled={bexLoading}
                                >
                                    Sacuvaj i proveri
                                </button>
                                <button
                                    className="btn-default"
                                    onClick={() => setIsEditingAddress(false)}
                                    disabled={bexLoading}
                                >
                                    Otkazi
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="bex-actions">
                        <a
                            className="btn-default"
                            href={`/orders/${order._id}/packing-slip`}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Stampaj za pakovanje
                        </a>
                        {!bexShipmentId && (
                            <button
                                className="btn-default"
                                onClick={handleCreateBexShipment}
                                disabled={createBexDisabled}
                                title="Proveri adresu i kreiraj Bex posiljku"
                            >
                            Kreiraj Bex posiljku
                        </button>
                    )}
                    {!bexShipmentId && !isEditingAddress && (
                        <button
                            className="btn-default"
                            onClick={() => setIsEditingAddress(true)}
                            disabled={bexLoading}
                        >
                            Ispravi adresu
                        </button>
                    )}
                    {bex.lastError && (
                        <button
                            className="btn-default"
                            onClick={handleBexPreview}
                            disabled={bexLoading}
                        >
                            Bex preview
                        </button>
                    )}
                    {bex.lastError && (
                        <button
                            className="btn-default"
                            onClick={handleCopyBexSupportEmail}
                            disabled={bexLoading}
                        >
                            Kopiraj Bex email
                        </button>
                    )}
                    {bexShipmentId && (
                        <button
                            className="btn-default"
                                onClick={handleBexStatus}
                                disabled={bexLoading}
                            >
                                Proveri Bex status
                            </button>
                        )}
                        {bexShipmentId && (
                            <a
                                className="btn-default"
                                href={`/api/orders/${order._id}/bex?action=label`}
                                target="_blank"
                                rel="noreferrer"
                            >
                                Stampaj adresnicu
                            </a>
                        )}
                        {bexShipmentId && (
                            <button
                                className="btn-red"
                                onClick={handleCancelBexShipment}
                                disabled={bexLoading}
                            >
                                Storniraj Bex posiljku
                            </button>
                        )}
                    </div>
                </div>

                <div className="modal-actions">
                    <button className="btn-default" onClick={onClose}>Zatvori</button>
                    <button className="btn-red" onClick={handleDelete}>Izbrisi</button>
                </div>
            </div>
        </div>
    );
}

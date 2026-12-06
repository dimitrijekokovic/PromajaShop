import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { isDevAdminRequest } from "@/lib/devAuth";

function serializeForPage(value) {
  if (value instanceof Date) return value.toISOString();

  if (value && typeof value === "object") {
    if (typeof value.toHexString === "function") return value.toString();
    if (Array.isArray(value)) return value.map(serializeForPage);

    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        key,
        serializeForPage(nestedValue),
      ]),
    );
  }

  return value;
}

function formatDate(value) {
  if (!value) return "";

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleString();
}

function formatMoney(value) {
  return `${Number(value || 0).toLocaleString("sr-RS")} RSD`;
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

function getDeliveryFee(order) {
  const orderTotal = Number(order.total || 0);
  return Number(order.bex?.deliveryFee ?? (order.pricingVersion === 2 ? order.shippingCost : (orderTotal > 6000 ? 0 : 480)));
}

function getCollectionAmount(order, deliveryFee) {
  return Number(
    order.bex?.collectionAmount ||
      order.bex?.payToSender ||
      (order.pricingVersion === 2 ? order.totalWithShipping : Number(order.total || 0) + deliveryFee),
  );
}

export default function PackingSlipPage({ order }) {
  if (!order) {
    return <main className="packing-page">Porudzbina nije pronadjena.</main>;
  }

  const shipmentId = getBexShipmentId(order);
  const deliveryFee = getDeliveryFee(order);
  const collectionAmount = getCollectionAmount(order, deliveryFee);

  return (
    <main className="packing-page">
      <div className="packing-actions no-print">
        <button onClick={() => window.print()}>Stampaj</button>
        <button onClick={() => window.close()}>Zatvori</button>
      </div>

      <section className="packing-sheet">
        <header className="packing-header">
          <div>
            <h1>Promaja Fishing</h1>
            <p>Lista za pakovanje</p>
          </div>
          <div>
            <span>Porudzbina</span>
            <strong>{String(order._id).slice(-8).toUpperCase()}</strong>
          </div>
        </header>

        <div className="packing-meta">
          <div>
            <span>Datum</span>
            <strong>{formatDate(order.createdAt)}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong>{order.status || "pending"}</strong>
          </div>
          <div>
            <span>Bex broj</span>
            <strong>{shipmentId || "-"}</strong>
          </div>
        </div>

        <section className="packing-section">
          <h2>Kupac</h2>
          <div className="packing-grid">
            <div>
              <span>Ime</span>
              <strong>{order.name}</strong>
            </div>
            <div>
              <span>Telefon</span>
              <strong>{order.phoneNumber}</strong>
            </div>
            <div>
              <span>Email</span>
              <strong>{order.email}</strong>
            </div>
            <div>
              <span>Grad</span>
              <strong>
                {order.postalCode} {order.city}
              </strong>
            </div>
            <div className="packing-wide">
              <span>Adresa</span>
              <strong>{order.streetAddress}</strong>
            </div>
          </div>
        </section>

        <section className="packing-section">
          <h2>Proizvodi</h2>
          <table className="packing-products">
            <thead>
              <tr>
                <th>Proizvod</th>
                <th>Kolicina</th>
                <th>Cena</th>
                <th>Ukupno</th>
              </tr>
            </thead>
            <tbody>
              {order.products.map((product, index) => {
                const quantity = Number(product.quantity || 1);
                const price = Number(product.price || 0);

                return (
                  <tr key={`${product.productId || product.name}-${index}`}>
                    <td>{product.name}</td>
                    <td>{quantity}</td>
                    <td>{price ? formatMoney(price) : "-"}</td>
                    <td>{price ? formatMoney(price * quantity) : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="packing-summary">
          {order.pricingVersion === 2 && <>
            <div><span>Proizvodi pre popusta</span><strong>{formatMoney(order.subtotal)}</strong></div>
            <div><span>Popust {order.coupon?.code || ""}</span><strong>-{formatMoney(order.discountAmount)}</strong></div>
          </>}
          <div>
            <span>Roba</span>
            <strong>{formatMoney(order.total)}</strong>
          </div>
          <div>
            <span>Dodatak za dostavu u otkupu</span>
            <strong>{formatMoney(deliveryFee)}</strong>
          </div>
          <div>
            <span>Otkup od kupca</span>
            <strong>{formatMoney(collectionAmount)}</strong>
          </div>
          <div>
            <span>Bex usluga</span>
            <strong>Posiljalac placa pri predaji</strong>
          </div>
        </section>

        <footer className="packing-footer">
          <div>
            <span>Proverio</span>
            <strong />
          </div>
          <div>
            <span>Spakovao</span>
            <strong />
          </div>
        </footer>
      </section>
    </main>
  );
}

export async function getServerSideProps(context) {
  const session = await getServerSession(context.req, context.res, authOptions);

  if (session?.user?.role !== "admin" && !isDevAdminRequest(context.req)) {
    return {
      redirect: {
        destination: "/",
        permanent: false,
      },
    };
  }

  const { id } = context.params;
  if (!ObjectId.isValid(id)) {
    return { notFound: true };
  }

  const client = await clientPromise;
  const db = client.db();
  const order = await db
    .collection("orders")
    .findOne({ _id: new ObjectId(id) });

  if (!order) {
    return { notFound: true };
  }

  return {
    props: {
      order: serializeForPage(order),
    },
  };
}

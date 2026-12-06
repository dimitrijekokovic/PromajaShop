import { getOrderPaymentSummary } from "./orderPricing.js";

// Allocate net revenue in whole paras, preserving quantity and acquisition cost.
// A line may split into two unit prices one para apart for exact Excel totals.
export function discountedSaleRows(order, rows) {
  const summary = getOrderPaymentSummary(order);
  if (!summary.discountAmount) return rows;
  const gross = Math.round(summary.subtotal * 100), net = Math.round(summary.orderTotal * 100);
  let cumulativeGross = 0, allocated = 0;
  return rows.flatMap(row => {
    cumulativeGross += Math.round(row.price * 100) * row.quantity;
    const cumulativeNet = Number((BigInt(cumulativeGross) * BigInt(net) + BigInt(Math.floor(gross / 2))) / BigInt(gross));
    const lineNet = cumulativeNet - allocated; allocated = cumulativeNet;
    const unit = Math.floor(lineNet / row.quantity), extra = lineNet % row.quantity;
    return [[row.quantity - extra,unit],[extra,unit + 1]].filter(([quantity]) => quantity > 0).map(([quantity,price],index) => {
      const id = index === 0 ? row.id : row.id.endsWith(":once") ? row.id.replace(/:once$/,":round:once") : `${row.id}:round`;
      return { ...row, id, quantity, price: price / 100, revenue: price * quantity / 100,
        profit: Math.round((price - Math.round(row.cost * 100)) * quantity) / 100 };
    });
  });
}

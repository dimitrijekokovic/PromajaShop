// Copy to the admin project's lib/orderPricing.js before enabling live rewards.
function minor(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || !Number.isSafeInteger(Math.round(value * 100))) throw new Error("Neispravan obračun porudžbine.");
  return Math.round(value * 100);
}
export function getOrderPaymentSummary(order, config = { deliveryFee: 480, freeDeliveryThreshold: 6000 }) {
  if (order.pricingVersion === 2) {
    const subtotal = minor(order.subtotal), discount = minor(order.discountAmount), total = minor(order.total);
    const shipping = minor(order.shippingCost), payable = minor(order.totalWithShipping);
    const lineTotal = (order.products || []).reduce((sum, product) => {
      if (!Number.isSafeInteger(product.quantity) || product.quantity <= 0) throw new Error("Neispravna količina u porudžbini.");
      return sum + minor(product.price) * product.quantity;
    }, 0);
    if (discount > subtotal || subtotal !== lineTotal || subtotal - discount !== total || total + shipping !== payable) throw new Error("Iznosi porudžbine se ne poklapaju. Proverite obračun pre BEX slanja.");
    return { orderTotal: total / 100, subtotal: subtotal / 100, discountAmount: discount / 100, deliveryFee: shipping / 100, collectionAmount: payable / 100 };
  }
  // Existing orders retain the original delivery and COD calculation.
  const orderTotal = Number(order.total) || 0;
  const deliveryFee = orderTotal > config.freeDeliveryThreshold ? 0 : config.deliveryFee;
  return { orderTotal, deliveryFee, collectionAmount: Math.round(orderTotal + deliveryFee) };
}

const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function getEligibleLines(coupon, lines) {
  if (coupon.applyTo === "products") {
    const allowed = new Set((coupon.productIds || []).map(String));
    return lines.filter((line) => allowed.has(String(line.product._id)));
  }
  if (coupon.applyTo === "categories") {
    const allowed = new Set((coupon.categoryIds || []).map(String));
    return lines.filter((line) => allowed.has(String(line.product.category_id)));
  }
  if (coupon.applyTo === "brands") {
    const allowed = new Set((coupon.brandIds || []).map(String));
    return lines.filter((line) => allowed.has(String(line.product.brand_id)));
  }
  return lines;
}

function calculateCouponDiscount(coupon, lines, shipping) {
  const eligible = getEligibleLines(coupon, lines);
  if (coupon.type === "free_shipping") return eligible.length ? Math.max(0, Number(shipping) || 0) : 0;
  const eligibleSubtotal = roundMoney(eligible.reduce((sum, line) => sum + Number(line.price || 0) * Number(line.qty || 0), 0));
  if (!eligible.length || eligibleSubtotal <= 0) return 0;
  if (coupon.type === "percentage") {
    const amount = eligibleSubtotal * Number(coupon.value || 0) / 100;
    return roundMoney(coupon.maxDiscountAmount != null ? Math.min(amount, Number(coupon.maxDiscountAmount)) : amount);
  }
  if (coupon.type === "fixed") return roundMoney(Math.min(eligibleSubtotal, Number(coupon.value || 0)));
  if (coupon.type === "buy_x_get_y") {
    const buy = Math.max(1, Number(coupon.buyQuantity) || 1);
    const get = Math.max(1, Number(coupon.getQuantity) || 1);
    const quantity = eligible.reduce((sum, line) => sum + Math.max(0, Number(line.qty) || 0), 0);
    const freeCount = Math.floor(quantity / (buy + get)) * get;
    const sorted = eligible.flatMap((line) => Array.from({ length: Math.max(0, Number(line.qty) || 0) }, () => Number(line.price) || 0)).sort((a, b) => a - b);
    return roundMoney(sorted.slice(0, freeCount).reduce((sum, price) => sum + price, 0));
  }
  return 0;
}

async function validateCoupon({ storeId, userId, code, lines, subtotal, shipping = 0, session }) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) throw Object.assign(new Error("Enter a coupon code."), { status: 400, code: "COUPON_CODE_REQUIRED" });
  const now = new Date();
  const query = Coupon.findOne({ code: normalized, isArchived: false });
  if (session) query.session(session);
  const coupon = await query;
  if (!coupon) throw Object.assign(new Error("This coupon is not available."), { status: 400, code: "COUPON_INVALID" });
  if (!coupon.isActive || coupon.startDate > now || coupon.endDate < now) throw Object.assign(new Error("This coupon is inactive or expired."), { status: 400, code: "COUPON_INACTIVE" });
  if (Number(subtotal) < Number(coupon.minOrderAmount || 0)) {
    const requiredAmount = Number(coupon.minOrderAmount) || 0;
    const currentAmount = Number(subtotal) || 0;
    throw Object.assign(new Error("Your order must be at least " + requiredAmount.toLocaleString() + " to use this coupon."), { status: 400, code: "COUPON_MIN_ORDER", details: { requiredAmount, currentAmount, remainingAmount: roundMoney(Math.max(0, requiredAmount - currentAmount)) } });
  }
  if (coupon.applyTo !== "all" && getEligibleLines(coupon, lines).length === 0) throw Object.assign(new Error("This coupon does not apply to the products in your cart."), { status: 400, code: "COUPON_NOT_APPLICABLE" });
  let usageQuery = CouponUsage.countDocuments({ coupon_id: coupon._id, user_id: userId, status: "redeemed" });
  if (session) usageQuery = usageQuery.session(session);
  const usedByCustomer = await usageQuery;
  if (coupon.perCustomerLimit && usedByCustomer >= coupon.perCustomerLimit) throw Object.assign(new Error("You have reached the usage limit for this coupon."), { status: 400, code: "COUPON_CUSTOMER_LIMIT" });
  if (coupon.usageLimit != null && coupon.usageCount >= coupon.usageLimit) throw Object.assign(new Error("This coupon has reached its total usage limit."), { status: 400, code: "COUPON_USAGE_LIMIT" });
  const discount = Math.min(roundMoney(Number(subtotal) + Number(shipping)), calculateCouponDiscount(coupon, lines, shipping));
  if (!(discount > 0)) {
    const details = {};
    if (coupon.type === "buy_x_get_y") {
      const eligibleQuantity = getEligibleLines(coupon, lines).reduce((sum, line) => sum + Math.max(0, Number(line.qty) || 0), 0);
      const requiredQuantity = Math.max(1, Number(coupon.buyQuantity) || 1) + Math.max(1, Number(coupon.getQuantity) || 1);
      details.requiredQuantity = requiredQuantity;
      details.currentQuantity = eligibleQuantity;
      details.remainingQuantity = Math.max(0, requiredQuantity - eligibleQuantity);
    }
    throw Object.assign(new Error("This coupon does not discount the current order."), { status: 400, code: "COUPON_NO_DISCOUNT", ...(Object.keys(details).length ? { details } : {}) });
  }
  return { coupon, discount: roundMoney(discount), code: normalized };
}

module.exports = { validateCoupon, calculateCouponDiscount };

async function reverseCouponUsage({ orderId, reason }) {
  const usage = await CouponUsage.findOneAndUpdate(
    { order_id: orderId, status: "redeemed" },
    { $set: { status: "reversed", reversedAt: new Date(), reversalReason: String(reason || "order cancelled") } },
    { returnDocument: "after" },
  );
  if (!usage) return false;
  await Coupon.updateOne({ _id: usage.coupon_id, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } });
  return true;
}
module.exports.reverseCouponUsage = reverseCouponUsage;

const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const refId = (value) => String(value?._id || value || "");
const refName = (value) => String(value?.name || "");

function lineSubtotal(line) {
  return roundMoney(Math.max(0, Number(line.price) || 0) * Math.max(0, Number(line.qty) || 0));
}

function getEligibleLines(coupon, lines) {
  if (coupon.applyTo === "products") {
    const allowed = new Set((coupon.productIds || []).map(String));
    return lines.filter((line) => allowed.has(refId(line.product?._id)));
  }
  if (coupon.applyTo === "categories") {
    const allowed = new Set((coupon.categoryIds || []).map(String));
    return lines.filter((line) => allowed.has(refId(line.product?.category_id)));
  }
  if (coupon.applyTo === "brands") {
    const allowed = new Set((coupon.brandIds || []).map(String));
    return lines.filter((line) => allowed.has(refId(line.product?.brand_id)));
  }
  return lines;
}

function getEligibility(coupon, lines) {
  const eligibleLines = getEligibleLines(coupon, lines);
  const eligibleLineSet = new Set(eligibleLines);
  const eligibleSubtotal = roundMoney(eligibleLines.reduce((sum, line) => sum + lineSubtotal(line), 0));
  const eligibleQuantity = eligibleLines.reduce((sum, line) => sum + Math.max(0, Number(line.qty) || 0), 0);
  const requiredAmount = Number(coupon.minOrderAmount) || 0;
  const requiredQuantity = coupon.type === "buy_x_get_y"
    ? Math.max(1, Number(coupon.buyQuantity) || 1) + Math.max(1, Number(coupon.getQuantity) || 1)
    : 0;
  const describeLine = (line) => ({
    productId: refId(line.product?._id),
    name: String(line.product?.name || "Product"),
    image: String(line.variant?.images?.[0]?.img_url || line.product?.primary_image || ""),
    brand: refName(line.product?.brand_id),
    category: refName(line.product?.category_id),
    quantity: Math.max(0, Number(line.qty) || 0),
    unitPrice: Math.max(0, Number(line.price) || 0),
    subtotal: lineSubtotal(line),
  });
  return {
    eligibleSubtotal,
    eligibleQuantity,
    requiredAmount,
    currentAmount: eligibleSubtotal,
    remainingAmount: roundMoney(Math.max(0, requiredAmount - eligibleSubtotal)),
    requiredQuantity,
    currentQuantity: eligibleQuantity,
    remainingQuantity: Math.max(0, requiredQuantity - eligibleQuantity),
    eligibleProducts: eligibleLines.map(describeLine),
    excludedProducts: lines.filter((line) => !eligibleLineSet.has(line)).map(describeLine),
  };
}

function calculateCouponDiscount(coupon, lines, shipping) {
  const eligible = getEligibleLines(coupon, lines);
  if (!eligible.length) return 0;
  if (coupon.type === "free_shipping") {
    const shippingDiscount = Math.max(0, Number(shipping) || 0);
    return roundMoney(coupon.maxDiscountAmount != null
      ? Math.min(shippingDiscount, Number(coupon.maxDiscountAmount))
      : shippingDiscount);
  }
  const eligibleSubtotal = roundMoney(eligible.reduce((sum, line) => sum + lineSubtotal(line), 0));
  if (!eligible.length || eligibleSubtotal <= 0) return 0;
  let amount = 0;
  if (coupon.type === "percentage") {
    amount = eligibleSubtotal * Number(coupon.value || 0) / 100;
  } else if (coupon.type === "fixed") {
    amount = Math.min(eligibleSubtotal, Number(coupon.value || 0));
  } else if (coupon.type === "buy_x_get_y") {
    const buy = Math.max(1, Number(coupon.buyQuantity) || 1);
    const get = Math.max(1, Number(coupon.getQuantity) || 1);
    const quantity = eligible.reduce((sum, line) => sum + Math.max(0, Number(line.qty) || 0), 0);
    const freeCount = Math.floor(quantity / (buy + get)) * get;
    const sorted = eligible.flatMap((line) => Array.from({ length: Math.max(0, Number(line.qty) || 0) }, () => Number(line.price) || 0)).sort((a, b) => a - b);
    amount = sorted.slice(0, freeCount).reduce((sum, price) => sum + price, 0);
  }
  if (coupon.maxDiscountAmount != null) amount = Math.min(amount, Number(coupon.maxDiscountAmount));
  return roundMoney(Math.min(eligibleSubtotal, Math.max(0, amount)));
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
  const eligibility = getEligibility(coupon, lines);
  if (eligibility.eligibleProducts.length === 0) {
    throw Object.assign(new Error("This voucher cannot be applied because your cart does not contain any eligible products."), {
      status: 400,
      code: "COUPON_NOT_APPLICABLE",
      details: eligibility,
    });
  }
  if (eligibility.eligibleSubtotal < eligibility.requiredAmount) {
    throw Object.assign(new Error("Your eligible products must total at least " + eligibility.requiredAmount.toLocaleString() + " to use this coupon."), {
      status: 400,
      code: "COUPON_MIN_ORDER",
      details: eligibility,
    });
  }
  let usageQuery = CouponUsage.countDocuments({ coupon_id: coupon._id, user_id: userId, status: "redeemed" });
  if (session) usageQuery = usageQuery.session(session);
  const usedByCustomer = await usageQuery;
  if (coupon.perCustomerLimit && usedByCustomer >= coupon.perCustomerLimit) throw Object.assign(new Error("You have reached the usage limit for this coupon."), { status: 400, code: "COUPON_CUSTOMER_LIMIT" });
  if (coupon.usageLimit != null && coupon.usageCount >= coupon.usageLimit) throw Object.assign(new Error("This coupon has reached its total usage limit."), { status: 400, code: "COUPON_USAGE_LIMIT" });
  const discount = roundMoney(coupon.type === "free_shipping"
    ? Math.min(Math.max(0, Number(shipping) || 0), calculateCouponDiscount(coupon, lines, shipping))
    : Math.min(eligibility.eligibleSubtotal, calculateCouponDiscount(coupon, lines, shipping)));
  if (!(discount > 0)) {
    throw Object.assign(new Error("This coupon does not discount the current order."), {
      status: 400,
      code: "COUPON_NO_DISCOUNT",
      details: eligibility,
    });
  }
  return { coupon, discount, code: normalized, ...eligibility };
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

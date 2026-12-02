const Coupon = require("../models/Coupon");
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
  const requiredQuantity = 0;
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
  const exclusionReason = coupon.applyTo === "products"
    ? "This product is not selected for this coupon."
    : coupon.applyTo === "categories"
      ? "This product's category is not included in this coupon."
      : coupon.applyTo === "brands"
        ? "This product's brand is not included in this coupon."
        : "This product is not eligible for this coupon.";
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
    excludedProducts: lines.filter((line) => !eligibleLineSet.has(line)).map((line) => ({
      ...describeLine(line),
      reason: exclusionReason,
    })),
  };
}

function calculateCouponDiscount(coupon, lines, shipping) {
  const eligible = getEligibleLines(coupon, lines);
  if (!eligible.length) return 0;
  const eligibleSubtotal = roundMoney(eligible.reduce((sum, line) => sum + lineSubtotal(line), 0));
  if (!eligible.length || eligibleSubtotal <= 0) return 0;
  if (coupon.type !== "percentage") return 0;
  let amount = eligibleSubtotal * Number(coupon.value || 0) / 100;
  if (coupon.maxDiscountAmount != null) amount = Math.min(amount, Number(coupon.maxDiscountAmount));
  return roundMoney(Math.min(eligibleSubtotal, Math.max(0, amount)));
}

function calculateCouponTaxDiscount(coupon, lines, discount) {
  const eligible = getEligibleLines(coupon, lines);
  const eligibleSubtotal = eligible.reduce((sum, line) => sum + lineSubtotal(line), 0);
  if (!(eligibleSubtotal > 0) || !(discount > 0)) return 0;
  const discountRate = Math.min(1, discount / eligibleSubtotal);
  const taxDiscount = eligible.reduce((sum, line) => {
    const taxRate = Math.max(0, Number(line.product?.tax) || 0) / 100;
    return sum + lineSubtotal(line) * discountRate * taxRate;
  }, 0);
  return roundMoney(taxDiscount);
}

async function validateCoupon({ code, lines, subtotal, shipping = 0 }) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) throw Object.assign(new Error("Enter a coupon code to continue."), { status: 400, code: "COUPON_CODE_REQUIRED" });
  const now = new Date();
  const coupon = await Coupon.findOne({ code: normalized, type: "percentage", isArchived: false });
  if (!coupon) throw Object.assign(new Error("That coupon code isn't valid. Check it and try again."), { status: 400, code: "COUPON_INVALID" });
  const startTime = new Date(coupon.startDate).getTime();
  const endTime = new Date(coupon.endDate).getTime();
  const percentage = Number(coupon.value);
  const minimumAmount = coupon.minOrderAmount == null ? 0 : Number(coupon.minOrderAmount);
  const maximumDiscount = coupon.maxDiscountAmount == null ? null : Number(coupon.maxDiscountAmount);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime || !Number.isFinite(percentage) || percentage <= 0 || percentage > 100 || !Number.isFinite(minimumAmount) || minimumAmount < 0 || (maximumDiscount !== null && (!Number.isFinite(maximumDiscount) || maximumDiscount < 0))) {
    throw Object.assign(new Error("This coupon is invalid or unavailable."), { status: 400, code: "COUPON_INVALID" });
  }
  if (endTime < now.getTime()) throw Object.assign(new Error("This coupon has expired."), { status: 400, code: "COUPON_EXPIRED" });
  if (startTime > now.getTime()) throw Object.assign(new Error("This coupon is not active yet."), { status: 400, code: "COUPON_NOT_STARTED" });
  if (!coupon.isActive) throw Object.assign(new Error("This coupon is currently inactive."), { status: 400, code: "COUPON_INACTIVE" });
  const eligibility = getEligibility(coupon, lines);
  if (eligibility.eligibleProducts.length === 0) {
    throw Object.assign(new Error("No products in your cart are eligible for this coupon."), {
      status: 400,
      code: "COUPON_NOT_APPLICABLE",
      details: eligibility,
    });
  }
  if (eligibility.eligibleSubtotal < eligibility.requiredAmount) {
    const remaining = eligibility.remainingAmount.toLocaleString(undefined, { maximumFractionDigits: 2 });
    throw Object.assign(new Error("Add Rs. " + remaining + " more in eligible products to use this coupon."), {
      status: 400,
      code: "COUPON_MIN_ORDER",
      details: eligibility,
    });
  }
  const discount = roundMoney(Math.min(eligibility.eligibleSubtotal, calculateCouponDiscount(coupon, lines, shipping)));
  if (!(discount > 0)) {
    throw Object.assign(new Error("This coupon won't discount the current order."), {
      status: 400,
      code: "COUPON_NO_DISCOUNT",
      details: eligibility,
    });
  }
  const taxDiscount = calculateCouponTaxDiscount(coupon, lines, discount);
  return { coupon, discount, taxDiscount, code: normalized, ...eligibility };
}

module.exports = { validateCoupon, calculateCouponDiscount, calculateCouponTaxDiscount };

const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateCouponDiscount } = require("../services/couponService");

const p1 = { product: { _id: "p1", category_id: "c1" }, price: 100, qty: 2 };
const p2 = { product: { _id: "p2", category_id: "c2" }, price: 50, qty: 1 };

test("percentage coupon respects maximum discount cap", () => {
  assert.equal(calculateCouponDiscount({ type: "percentage", value: 20, maxDiscountAmount: 25, applyTo: "all" }, [p1, p2], 0), 25);
});
test("fixed coupon cannot discount more than eligible subtotal", () => {
  assert.equal(calculateCouponDiscount({ type: "fixed", value: 999, applyTo: "products", productIds: ["p2"] }, [p1, p2], 0), 50);
});
test("category targeting only discounts matching lines", () => {
  assert.equal(calculateCouponDiscount({ type: "percentage", value: 10, applyTo: "categories", categoryIds: ["c1"] }, [p1, p2], 0), 20);
});
test("brand targeting only discounts matching lines", () => {
  const lines = [{ product: { _id: "p1", brand_id: "b1" }, price: 100, qty: 1 }, { product: { _id: "p2", brand_id: "b2" }, price: 300, qty: 1 }];
  assert.equal(calculateCouponDiscount({ type: "fixed", value: 50, applyTo: "brands", brandIds: ["b1"] }, lines, 0), 50);
});
test("free shipping is bounded to shipping charge", () => {
  assert.equal(calculateCouponDiscount({ type: "free_shipping" }, [p1], 125), 125);
});
test("buy X get Y discounts cheapest eligible units only", () => {
  assert.equal(calculateCouponDiscount({ type: "buy_x_get_y", buyQuantity: 2, getQuantity: 1, applyTo: "all" }, [p1, p2], 0), 50);
});

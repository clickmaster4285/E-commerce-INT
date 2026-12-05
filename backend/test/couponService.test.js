const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateCouponDiscount, calculateCouponTaxDiscount } = require("../services/couponService");

const p1 = { product: { _id: "p1", category_id: "c1" }, price: 100, qty: 2 };
const p2 = { product: { _id: "p2", category_id: "c2" }, price: 50, qty: 1 };

test("percentage coupon respects maximum discount cap", () => {
  assert.equal(calculateCouponDiscount({ type: "percentage", value: 20, maxDiscountAmount: 25, applyTo: "all" }, [p1, p2], 0), 25);
});
test("category targeting only discounts matching lines", () => {
  assert.equal(calculateCouponDiscount({ type: "percentage", value: 10, applyTo: "categories", categoryIds: ["c1"] }, [p1, p2], 0), 20);
});
test("brand targeting only discounts matching lines", () => {
  const lines = [{ product: { _id: "p1", brand_id: "b1" }, price: 100, qty: 1 }, { product: { _id: "p2", brand_id: "b2" }, price: 300, qty: 1 }];
  assert.equal(calculateCouponDiscount({ type: "percentage", value: 50, applyTo: "brands", brandIds: ["b1"] }, lines, 0), 50);
});

test("legacy coupon types do not calculate discounts", () => {
  for (const type of ["fixed", "free_shipping", "buy_x_get_y"]) {
    assert.equal(calculateCouponDiscount({ type, value: 50, applyTo: "all" }, [p1, p2], 125), 0);
  }
});

test("percentage discounts only apply to eligible cart lines", () => {
  const targetedLines = [
    { product: { _id: "p1", category_id: "c1", brand_id: "b1" }, price: 100, qty: 2 },
    { product: { _id: "p2", category_id: "c2", brand_id: "b2" }, price: 50, qty: 1 },
  ];
  const cases = [
    [{ type: "percentage", value: 20, applyTo: "products", productIds: ["p1"] }, 0, 40],
    [{ type: "percentage", value: 100, applyTo: "categories", categoryIds: ["c1"] }, 0, 200],
    [{ type: "percentage", value: 50, applyTo: "brands", brandIds: ["b1"] }, 75, 100],
  ];

  for (const [coupon, shipping, expected] of cases) {
    assert.equal(calculateCouponDiscount(coupon, targetedLines, shipping), expected, coupon.type);
    const ineligible = { ...coupon, productIds: ["missing"], categoryIds: ["missing"], brandIds: ["missing"] };
    assert.equal(calculateCouponDiscount(ineligible, targetedLines, shipping), 0, "percentage coupon with no eligible lines");
  }
});

test("maximum discount caps apply to percentage coupons", () => {
  const lines = [{ product: { _id: "p1" }, price: 100, qty: 3 }];
  assert.equal(calculateCouponDiscount({ type: "percentage", value: 100, maxDiscountAmount: 50, applyTo: "all" }, lines, 0), 50);
});

test("coupon tax reduction follows the discount and only eligible products", () => {
  const lines = [
    { product: { _id: "p1", tax: 10 }, price: 100, qty: 2 },
    { product: { _id: "p2", tax: 20 }, price: 50, qty: 1 },
  ];
  assert.equal(calculateCouponTaxDiscount({ applyTo: "all" }, lines, 50), 6);
  assert.equal(calculateCouponTaxDiscount({ applyTo: "products", productIds: ["p1"] }, lines, 40), 4);
  assert.equal(calculateCouponTaxDiscount({ applyTo: "all" }, lines, 25), 3, "a maximum-discount cap scales down the tax reduction");
});

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
require("dotenv").config({ path: require("node:path").join(__dirname, "..", ".env"), quiet: true });
process.env.JWT_USER_ACCESS_SECRET = process.env.JWT_USER_ACCESS_SECRET || "coupon-test-user-access";
process.env.JWT_ADMIN_ACCESS_SECRET = process.env.JWT_ADMIN_ACCESS_SECRET || "coupon-test-admin-access";
const app = require("../app");
const tokens = require("../utils/tokens");
const Store = require("../models/Store");
const User = require("../models/User");
const Employee = require("../models/Employee");
const Address = require("../models/Address");
const Product = require("../models/Product");
const Brand = require("../models/Brand");
const Category = require("../models/Category");
const Variant = require("../models/Variant");
const Coupon = require("../models/Coupon");
const Order = require("../models/Order");

const API = process.env.API_PREFIX || "/api";
const ROOT = process.env.ROOT_DOMAIN || "localhost";
const baseUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/ecommerce";
const testUri = baseUri.replace(/\/([^/?]+)(\?|$)/, `/ecommerce_test_coupon_${process.pid}_${Date.now()}$2`);
let ctx;

test.before(async () => {
  try { await mongoose.connect(testUri, { serverSelectionTimeoutMS: 4000 }); } catch { return; }
  const storeId = new mongoose.Types.ObjectId();
  const subdomain = `coupon${Date.now().toString(36)}`;
  await Store.collection.insertOne({ _id: storeId, store_name: "Coupon Test Store", subdomain, store_status: "open", currency: "PKR" });
  const userId = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id: userId, storeId, name: "Coupon Buyer", username: `couponbuyer${Date.now()}`, email: `couponbuyer${Date.now()}@example.com`, status: "active", role: "user", is_deleted: false });
  const addressId = new mongoose.Types.ObjectId();
  await Address.collection.insertOne({ _id: addressId, storeId, user_id: userId, full_name: "Coupon Buyer", phone: "03001234567", street_address1: "Street 1", city: "Lahore", state: "Punjab", country: "Pakistan" });
  const productId = new mongoose.Types.ObjectId();
  const categoryId = new mongoose.Types.ObjectId();
  const brandId = new mongoose.Types.ObjectId();
  await Category.collection.insertOne({ _id: categoryId, storeId, category_code: `CC${Date.now()}`, name: "Coupon Category", is_deleted: false });
  await Brand.collection.insertOne({ _id: brandId, storeId, brand_code: `CB${Date.now()}`, name: "Coupon Brand", is_deleted: false });
  await Product.collection.insertOne({ _id: productId, storeId, name: "Coupon Product", category_id: categoryId, brand_id: brandId, status: "active", is_deleted: false, tax: 10 });
  const variantId = new mongoose.Types.ObjectId();
  await Variant.collection.insertOne({ _id: variantId, storeId, product_id: productId, sku: "COUPON-1", title: "Default", cost_price: 100, selling_price: 1000, quantity: 50 });
  const secondProductId = new mongoose.Types.ObjectId();
  const secondCategoryId = new mongoose.Types.ObjectId();
  await Category.collection.insertOne({ _id: secondCategoryId, storeId, category_code: `CO${Date.now()}`, name: "Other Category", is_deleted: false });
  await Product.collection.insertOne({ _id: secondProductId, storeId, name: "Other Product", category_id: secondCategoryId, brand_id: new mongoose.Types.ObjectId(), status: "active", is_deleted: false, tax: 0 });
  const secondVariantId = new mongoose.Types.ObjectId();
  await Variant.collection.insertOne({ _id: secondVariantId, storeId, product_id: secondProductId, sku: "COUPON-2", title: "Default", cost_price: 100, selling_price: 500, quantity: 50 });

  const adminId = new mongoose.Types.ObjectId();
  await Employee.collection.insertOne({ _id: adminId, storeId, name: "Coupon Admin", email: `couponadmin${Date.now()}@example.com`, username: `couponadmin${Date.now()}`, role: "admin", permissions: ["orders", "discounts"], status: "active", is_deleted: false });
  const storeBId = new mongoose.Types.ObjectId();
  const subdomainB = `${subdomain}b`;
  await Store.collection.insertOne({ _id: storeBId, store_name: "Other Store", subdomain: subdomainB, store_status: "open" });
  const userBId = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id: userBId, storeId: storeBId, name: "Other Buyer", username: `otherbuyer${Date.now()}`, email: `otherbuyer${Date.now()}@example.com`, status: "active", role: "user", is_deleted: false });
  const productBId = new mongoose.Types.ObjectId();
  await Product.collection.insertOne({ _id: productBId, storeId: storeBId, name: "Store B Product", category_id: new mongoose.Types.ObjectId(), brand_id: new mongoose.Types.ObjectId(), status: "active", is_deleted: false, tax: 0 });
  const variantBId = new mongoose.Types.ObjectId();
  await Variant.collection.insertOne({ _id: variantBId, storeId: storeBId, product_id: productBId, sku: "COUPON-B", title: "Default", cost_price: 100, selling_price: 1000, quantity: 20 });
  const couponId = new mongoose.Types.ObjectId();
  const now = new Date();
  await Coupon.collection.insertOne({ _id: couponId, storeId, code: "SAVE10", name: "Ten percent", type: "percentage", value: 10, maxDiscountAmount: 80, minOrderAmount: 0, applyTo: "all", productIds: [], categoryIds: [], startDate: new Date(now.getTime() - 86400000), endDate: new Date(now.getTime() + 86400000), visibility: "private", isActive: true, isArchived: false, createdBy: adminId });
  await Coupon.init(); await Order.init();
  ctx = {
    storeId, storeBId, host: `${subdomain}.${ROOT}`, hostB: `${subdomainB}.${ROOT}`,
    userToken: tokens.signAccess("user", { subjectId: userId, role: "user", storeId, sid: "coupon-test" }),
    userBToken: tokens.signAccess("user", { subjectId: userBId, role: "user", storeId: storeBId, sid: "coupon-test-b" }),
    adminToken: tokens.signAccess("admin", { subjectId: adminId, role: "admin", storeId, sid: "coupon-test-admin" }),
    addressId, productId, variantId, categoryId, brandId, secondProductId, secondVariantId, productBId, variantBId, couponId,
  };
});

test.after(async () => {
  if (mongoose.connection.readyState === 1) {
    await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).init().catch(() => {})));
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
  setImmediate(() => process.exit(0));
});

const cart = (productId = ctx.productId, variantId = ctx.variantId, price = 1000, qty = 1) => [{ id: String(productId), variant_id: String(variantId), name: "Coupon Product", qty, price, displayPrice: price }];
const validate = (code, items = cart(), host = ctx.host, token = ctx.userToken) => request(app).post(`${API}/coupons/validate`).set("Host", host).set("X-Auth-Aud", "user").set("Authorization", `Bearer ${token}`).send({ code, items, shipping: 0 });
const place = (code, token = ctx.userToken, addressId = ctx.addressId) => request(app).post(`${API}/orders`).set("Host", ctx.host).set("X-Auth-Aud", "user").set("Authorization", `Bearer ${token}`).send({ items: cart(), address_id: String(addressId), payment_method: "cod", shipping_method: "standard", coupon_code: code });

test("coupon is store-scoped, priced server-side, and snapshotted on the order", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const preview = await validate("save10");
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.data.discount, 80, "maximum discount cap is applied");
  assert.equal(preview.body.data.taxDiscount, 8, "coupon discount reduces tax on eligible products");
  assert.equal(preview.body.data.tax, 92);
  const crossStore = await validate("SAVE10", cart(ctx.productBId, ctx.variantBId), ctx.hostB, ctx.userBToken);
  assert.equal(crossStore.status, 400);
  assert.equal(crossStore.body.code, "COUPON_INVALID");

  const placed = await place("SAVE10");
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const order = await Order.collection.findOne({ _id: new mongoose.Types.ObjectId(placed.body.data._id) });
  assert.equal(order.coupon.code, "SAVE10");
  assert.equal(order.coupon.discount, 80);
  assert.equal(order.tax, 92, "the placed order uses the coupon-adjusted tax");
  assert.equal(order.total, order.subtotal + order.shipping + order.tax - order.coupon.discount);
  await Coupon.collection.updateOne({ _id: ctx.couponId }, { $set: { name: "Edited later" } });
  assert.equal((await Order.collection.findOne({ _id: order._id })).coupon.name, "Ten percent", "order snapshot remains unchanged");
  const failed = await request(app).patch(`${API}/orders/admin/${order._id}/payment`).set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`).send({ status: "failed" });
  assert.equal(failed.status, 200, JSON.stringify(failed.body));
  assert.equal((await Order.collection.findOne({ _id: order._id })).coupon.code, "SAVE10");
});

test("inactive, expired, minimum-order, and targeted coupons are rejected when ineligible", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const admin = new mongoose.Types.ObjectId();
  const base = { storeId: ctx.storeId, name: "Test", type: "percentage", value: 20, applyTo: "all", productIds: [], categoryIds: [], startDate: new Date(Date.now() - 86400000), endDate: new Date(Date.now() + 86400000), visibility: "private", isActive: true, isArchived: false, createdBy: admin };
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "OFFLINE", isActive: false });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "EXPIRED", endDate: new Date(Date.now() - 1000) });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "MINIMUM", minOrderAmount: 2000 });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ONLYONE", applyTo: "products", productIds: [ctx.productId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ONLYCATEGORY", applyTo: "categories", categoryIds: [ctx.categoryId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ONLYBRAND", applyTo: "brands", brandIds: [ctx.brandId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ELIGIBLEMIN", minOrderAmount: 1200, applyTo: "products", productIds: [ctx.productId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "EXACTMIN", minOrderAmount: 1000 });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ABOVEMIN", minOrderAmount: 999 });
  for (const [code, expected] of [["OFFLINE", "COUPON_INACTIVE"], ["EXPIRED", "COUPON_EXPIRED"], ["MINIMUM", "COUPON_MIN_ORDER"]]) {
    const res = await validate(code); assert.equal(res.status, 400); assert.equal(res.body.code, expected);
  }
  assert.equal((await validate("DOESNOTEXIST")).body.code, "COUPON_INVALID");
  const expired = await validate("EXPIRED");
  assert.equal(expired.body.message, "This coupon has expired.");
  assert.equal((await validate("EXACTMIN")).status, 200, "an eligible subtotal exactly at the minimum qualifies");
  assert.equal((await validate("ABOVEMIN")).status, 200, "an eligible subtotal above the minimum qualifies");
  const restricted = await validate("ONLYONE", cart(ctx.secondProductId, ctx.secondVariantId, 500));
  assert.equal(restricted.status, 400); assert.equal(restricted.body.code, "COUPON_NOT_APPLICABLE");
  assert.equal(restricted.body.message, "No products in your cart are eligible for this coupon.");
  assert.equal(restricted.body.details.eligibleProducts.length, 0);
  assert.equal(restricted.body.details.excludedProducts[0].name, "Other Product");
  assert.equal(restricted.body.details.excludedProducts[0].reason, "This product is not selected for this coupon.");
  const categoryQualified = await validate("ONLYCATEGORY");
  assert.equal(categoryQualified.status, 200);
  assert.equal(categoryQualified.body.data.eligibleProducts[0].category, "Coupon Category");
  const categoryRestricted = await validate("ONLYCATEGORY", cart(ctx.secondProductId, ctx.secondVariantId, 500));
  assert.equal(categoryRestricted.status, 400);
  assert.equal(categoryRestricted.body.code, "COUPON_NOT_APPLICABLE");
  assert.equal((await validate("ONLYBRAND")).status, 200);
  const brandRestricted = await validate("ONLYBRAND", cart(ctx.secondProductId, ctx.secondVariantId, 500));
  assert.equal(brandRestricted.status, 400); assert.equal(brandRestricted.body.code, "COUPON_NOT_APPLICABLE");

  const mixedCart = [
    ...cart(ctx.productId, ctx.variantId, 1),
    ...cart(ctx.secondProductId, ctx.secondVariantId, 1),
  ];
  const partial = await validate("ONLYONE", mixedCart);
  assert.equal(partial.status, 200, JSON.stringify(partial.body));
  assert.equal(partial.body.data.eligibleSubtotal, 1000);
  assert.equal(partial.body.data.eligibleProducts.length, 1);
  assert.equal(partial.body.data.excludedProducts.length, 1);
  assert.equal(partial.body.data.excludedProducts[0].name, "Other Product");

  const belowEligibleMinimum = await validate("ELIGIBLEMIN", mixedCart);
  assert.equal(belowEligibleMinimum.status, 400);
  assert.equal(belowEligibleMinimum.body.code, "COUPON_MIN_ORDER");
  assert.equal(belowEligibleMinimum.body.details.currentAmount, 1000);
  assert.equal(belowEligibleMinimum.body.details.remainingAmount, 200);
  assert.equal(belowEligibleMinimum.body.message, "Add Rs. 200 more in eligible products to use this coupon.");
  const increasedQuantity = await validate("ELIGIBLEMIN", cart(ctx.productId, ctx.variantId, 1000, 2));
  assert.equal(increasedQuantity.status, 200, JSON.stringify(increasedQuantity.body));
  assert.equal(increasedQuantity.body.data.eligibleSubtotal, 2000, "eligible quantity is included in the minimum");
  const removedEligibleProduct = await validate("ONLYONE", cart(ctx.secondProductId, ctx.secondVariantId, 500));
  assert.equal(removedEligibleProduct.body.code, "COUPON_NOT_APPLICABLE", "removing the only eligible product invalidates the coupon");
});

test("public storefront list includes only public active in-date coupons", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "PUBLIC1", name: "Public", type: "percentage", value: 10, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "public", isActive: true, isArchived: false, createdBy: new mongoose.Types.ObjectId() });
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "LEGACY1", name: "Legacy", type: "fixed", value: 10, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "public", isActive: true, isArchived: false, createdBy: new mongoose.Types.ObjectId() });
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "INVALID1", name: "Invalid", type: "percentage", value: 150, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "public", isActive: true, isArchived: false, createdBy: new mongoose.Types.ObjectId() });
  const res = await request(app).get(`${API}/coupons/storefront/available`).set("Host", ctx.host);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.some((coupon) => coupon.code === "PUBLIC1"));
  assert.ok(!res.body.data.some((coupon) => coupon.code === "LEGACY1"));
  assert.ok(!res.body.data.some((coupon) => coupon.code === "INVALID1"));
  assert.equal((await validate("LEGACY1")).body.code, "COUPON_INVALID");
  assert.equal((await validate("INVALID1")).body.code, "COUPON_INVALID");
  assert.ok(!res.body.data.some((coupon) => coupon.code === "SAVE10"));
  const products = await request(app).get(`${API}/products/tiles?page=1&limit=10&category_ids=${ctx.categoryId}`).set("Host", ctx.host);
  assert.equal(products.status, 200, JSON.stringify(products.body));
  assert.equal(products.body.data.length, 1);
  assert.equal(products.body.data[0].category.name, "Coupon Category");
  assert.equal(products.body.data[0].brand.name, "Coupon Brand");
});

test("coupon can be applied repeatedly by the same customer", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const admin = new mongoose.Types.ObjectId();
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "REPEAT1", name: "Reusable offer", type: "percentage", value: 2.5, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "private", isActive: true, isArchived: false, createdBy: admin });
  const first = await place("REPEAT1");
  const second = await place("REPEAT1");
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.equal(first.body.data.coupon.code, "REPEAT1");
  assert.equal(second.body.data.coupon.code, "REPEAT1");
  assert.equal((await validate("REPEAT1")).status, 200);
});

test("removing a coupon leaves the order undiscounted", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const res = await request(app).post(`${API}/orders`).set("Host", ctx.host).set("X-Auth-Aud", "user").set("Authorization", `Bearer ${ctx.userToken}`).send({ items: cart(), address_id: String(ctx.addressId), payment_method: "cod", shipping_method: "standard" });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.coupon?.code || "", "");
  assert.equal(res.body.data.coupon_discount_minor || 0, 0);
  assert.equal(res.body.data.total, res.body.data.subtotal + res.body.data.shipping + res.body.data.tax);
});

test("admin coupon APIs create, inspect, update, toggle, and archive within the store", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const api = () => {
    const auth = (req) => req.set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`);
    return { get: (path) => auth(request(app).get(path)), post: (path) => auth(request(app).post(path)), patch: (path) => auth(request(app).patch(path)), delete: (path) => auth(request(app).delete(path)) };
  };
  const create = await api().post(`${API}/coupons`).send({ code: "ADMIN10", name: "Admin test", type: "percentage", value: 10, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), isActive: true });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  for (const [payload, description] of [
    [{ code: "FIXED10", name: "Fixed", type: "fixed", value: 10 }, "legacy type"],
    [{ code: "ZERO10", name: "Zero", type: "percentage", value: 0 }, "zero percentage"],
    [{ code: "OVER100", name: "Over", type: "percentage", value: 101 }, "percentage over 100"],
    [{ code: "NOVALUE", name: "Missing value", type: "percentage" }, "missing percentage"],
  ]) {
    const invalid = await api().post(`${API}/coupons`).send({ ...payload, startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000) });
    assert.equal(invalid.status, 400, description);
  }
  const id = create.body.data._id;
  assert.equal(String(create.body.data.storeId), String(ctx.storeId));
  assert.equal(create.body.data.visibility, "public");
  assert.equal((await api().patch(`${API}/coupons/${id}`).send({ type: "fixed", value: 10 })).status, 400);
  assert.equal((await api().patch(`${API}/coupons/${id}`).send({ value: 101 })).status, 400);
  assert.equal((await api().get(`${API}/coupons/${create.body.data._id}/redemptions`)).status, 404);
  assert.equal((await api().get(`${API}/coupons/analytics`)).status, 404);
  const duplicate = await api().post(`${API}/coupons`).send({ code: "ADMIN10", name: "Duplicate", type: "percentage", value: 5, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000) });
  assert.equal(duplicate.status, 409);
  assert.equal((await api().get(`${API}/coupons/${id}`)).status, 200);
  assert.ok((await api().get(`${API}/coupons/options/targets?type=products`)).body.data.length >= 1);
  const searchedTargets = await api().get(`${API}/coupons/options/targets?type=products&search=Coupon%20Product`);
  assert.ok(searchedTargets.body.data.some((target) => target.name === "Coupon Product"));
  assert.ok((await api().get(`${API}/coupons/options/targets?type=brands`)).body.data.length >= 1);
  const brandCoupon = await api().post(`${API}/coupons`).send({ code: "BRAND10", name: "Brand test", type: "percentage", value: 10, applyTo: "brands", brandIds: [String(ctx.brandId)], startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "private", isActive: true });
  assert.equal(brandCoupon.status, 201, JSON.stringify(brandCoupon.body));
  const update = await api().patch(`${API}/coupons/${id}`).send({ name: "Admin test updated" });
  assert.equal(update.status, 200); assert.equal(update.body.data.name, "Admin test updated");
  const off = await api().patch(`${API}/coupons/${id}/status`).send({ isActive: false });
  assert.equal(off.status, 200); assert.equal(off.body.data.isActive, false);
  const on = await api().patch(`${API}/coupons/${id}/status`).send({ isActive: true });
  assert.equal(on.status, 200); assert.equal(on.body.data.isActive, true);
  const list = await api().get(`${API}/coupons?search=ADMIN10`);
  assert.equal(list.status, 200); assert.ok(list.body.data.some((row) => String(row._id) === id));
  assert.equal((await api().delete(`${API}/coupons/${id}`)).status, 200);
  assert.equal((await api().get(`${API}/coupons/${id}`)).status, 404);

  const foreignId = new mongoose.Types.ObjectId();
  await Coupon.collection.insertOne({ _id: foreignId, storeId: ctx.storeBId, code: "ADMIN10", name: "Other tenant", type: "fixed", value: 1, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), isActive: true, isArchived: false, createdBy: new mongoose.Types.ObjectId() });
  assert.equal((await api().get(`${API}/coupons/${foreignId}`)).status, 404);
  assert.equal((await api().patch(`${API}/coupons/${foreignId}`).send({ name: "Tamper" })).status, 404);
  assert.equal((await Coupon.collection.findOne({ _id: foreignId })).name, "Other tenant");
});

test("refunding a paid coupon order retains its saved coupon snapshot", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "REFUND1", name: "Refund test", type: "percentage", value: 2, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "private", isActive: true, isArchived: false, createdBy: new mongoose.Types.ObjectId() });
  const placed = await place("REFUND1"); assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const id = placed.body.data._id;
  const admin = () => ({ patch: (path) => request(app).patch(path).set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`) });
  const paid = await admin().patch(`${API}/orders/admin/${id}/payment`).send({ status: "paid" });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const refund = await admin().patch(`${API}/orders/admin/${id}/payment`).send({ status: "refunded" });
  assert.equal(refund.status, 200, JSON.stringify(refund.body));
  assert.equal((await Order.collection.findOne({ _id: new mongoose.Types.ObjectId(id) })).coupon.code, "REFUND1");
  const repeated = await admin().patch(`${API}/orders/admin/${id}/payment`).send({ status: "refunded" });
  assert.equal(repeated.status, 200);
  assert.equal((await Order.collection.findOne({ _id: new mongoose.Types.ObjectId(id) })).coupon.code, "REFUND1");
});

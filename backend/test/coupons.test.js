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
const CouponUsage = require("../models/CouponUsage");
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
  const secondUserId = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id: secondUserId, storeId, name: "Second Buyer", username: `secondbuyer${Date.now()}`, email: `secondbuyer${Date.now()}@example.com`, status: "active", role: "user", is_deleted: false });
  const secondAddressId = new mongoose.Types.ObjectId();
  await Address.collection.insertOne({ _id: secondAddressId, storeId, user_id: secondUserId, full_name: "Second Buyer", phone: "03001234568", street_address1: "Street 2", city: "Lahore", state: "Punjab", country: "Pakistan" });
  const productId = new mongoose.Types.ObjectId();
  const categoryId = new mongoose.Types.ObjectId();
  const brandId = new mongoose.Types.ObjectId();
  await Category.collection.insertOne({ _id: categoryId, storeId, category_code: `CC${Date.now()}`, name: "Coupon Category", is_deleted: false });
  await Brand.collection.insertOne({ _id: brandId, storeId, brand_code: `CB${Date.now()}`, name: "Coupon Brand", is_deleted: false });
  await Product.collection.insertOne({ _id: productId, storeId, name: "Coupon Product", category_id: categoryId, brand_id: brandId, status: "active", is_deleted: false, tax: 0 });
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
  await Coupon.collection.insertOne({ _id: couponId, storeId, code: "SAVE10", name: "Ten percent", type: "percentage", value: 10, maxDiscountAmount: 80, minOrderAmount: 0, applyTo: "all", productIds: [], categoryIds: [], startDate: new Date(now.getTime() - 86400000), endDate: new Date(now.getTime() + 86400000), usageLimit: 1, perCustomerLimit: 1, visibility: "private", isActive: true, isArchived: false, usageCount: 0, createdBy: adminId });
  await Coupon.init(); await CouponUsage.init(); await Order.init();
  ctx = {
    storeId, storeBId, host: `${subdomain}.${ROOT}`, hostB: `${subdomainB}.${ROOT}`,
    userToken: tokens.signAccess("user", { subjectId: userId, role: "user", storeId, sid: "coupon-test" }),
    secondUserToken: tokens.signAccess("user", { subjectId: secondUserId, role: "user", storeId, sid: "coupon-test-second" }),
    userBToken: tokens.signAccess("user", { subjectId: userBId, role: "user", storeId: storeBId, sid: "coupon-test-b" }),
    adminToken: tokens.signAccess("admin", { subjectId: adminId, role: "admin", storeId, sid: "coupon-test-admin" }),
    addressId, secondAddressId, productId, variantId, categoryId, brandId, secondProductId, secondVariantId, productBId, variantBId, couponId,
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

test("coupon is store-scoped, priced server-side, capped, and snapshotted on the order", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const preview = await validate("save10");
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.data.discount, 80, "maximum discount cap is applied");
  const crossStore = await validate("SAVE10", cart(ctx.productBId, ctx.variantBId), ctx.hostB, ctx.userBToken);
  assert.equal(crossStore.status, 400);
  assert.equal(crossStore.body.code, "COUPON_INVALID");

  const placed = await place("SAVE10");
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const order = await Order.collection.findOne({ _id: new mongoose.Types.ObjectId(placed.body.data._id) });
  assert.equal(order.coupon.code, "SAVE10");
  assert.equal(order.coupon.discount, 80);
  assert.equal(order.total, order.subtotal + order.shipping + order.tax - order.coupon.discount);
  assert.equal(await CouponUsage.collection.countDocuments({ coupon_id: ctx.couponId, status: "redeemed" }), 1);
  assert.equal((await Coupon.collection.findOne({ _id: ctx.couponId })).usageCount, 1);
  await Coupon.collection.updateOne({ _id: ctx.couponId }, { $set: { name: "Edited later" } });
  assert.equal((await Order.collection.findOne({ _id: order._id })).coupon.name, "Ten percent", "order snapshot remains unchanged");
  const limited = await validate("SAVE10");
  assert.equal(limited.status, 400);
  assert.equal(limited.body.code, "COUPON_CUSTOMER_LIMIT");

  const failed = await request(app).patch(`${API}/orders/admin/${order._id}/payment`).set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`).send({ status: "failed" });
  assert.equal(failed.status, 200, JSON.stringify(failed.body));
  assert.equal((await Coupon.collection.findOne({ _id: ctx.couponId })).usageCount, 0, "failed payment releases total usage");
  assert.equal((await CouponUsage.collection.findOne({ order_id: order._id })).status, "reversed");
  assert.equal((await Order.collection.findOne({ _id: order._id })).coupon.code, "SAVE10");
  const history = await request(app).get(`${API}/coupons/${ctx.couponId}/redemptions`).set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`);
  assert.equal(history.status, 200); assert.ok(history.body.data.some((usage) => String(usage.order_id?._id || usage.order_id) === String(order._id) && usage.status === "reversed"));
});

test("inactive, expired, minimum-order, and targeted coupons are rejected when ineligible", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const admin = new mongoose.Types.ObjectId();
  const base = { storeId: ctx.storeId, name: "Test", type: "fixed", value: 20, applyTo: "all", productIds: [], categoryIds: [], startDate: new Date(Date.now() - 86400000), endDate: new Date(Date.now() + 86400000), visibility: "private", isActive: true, isArchived: false, usageCount: 0, perCustomerLimit: 2, createdBy: admin };
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "OFFLINE", isActive: false });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "EXPIRED", endDate: new Date(Date.now() - 1000) });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "MINIMUM", minOrderAmount: 2000 });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ONLYONE", applyTo: "products", productIds: [ctx.productId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ONLYCATEGORY", applyTo: "categories", categoryIds: [ctx.categoryId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ONLYBRAND", applyTo: "brands", brandIds: [ctx.brandId] });
  await Coupon.collection.insertOne({ ...base, _id: new mongoose.Types.ObjectId(), code: "ELIGIBLEMIN", minOrderAmount: 1200, applyTo: "products", productIds: [ctx.productId] });
  for (const [code, expected] of [["OFFLINE", "COUPON_INACTIVE"], ["EXPIRED", "COUPON_INACTIVE"], ["MINIMUM", "COUPON_MIN_ORDER"]]) {
    const res = await validate(code); assert.equal(res.status, 400); assert.equal(res.body.code, expected);
  }
  const restricted = await validate("ONLYONE", cart(ctx.secondProductId, ctx.secondVariantId, 500));
  assert.equal(restricted.status, 400); assert.equal(restricted.body.code, "COUPON_NOT_APPLICABLE");
  assert.equal(restricted.body.message, "This voucher cannot be applied because your cart does not contain any eligible products.");
  assert.equal(restricted.body.details.eligibleProducts.length, 0);
  assert.equal(restricted.body.details.excludedProducts[0].name, "Other Product");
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
});

test("public storefront list includes only public active in-date coupons", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "PUBLIC1", name: "Public", type: "fixed", value: 10, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "public", isActive: true, isArchived: false, usageCount: 0, createdBy: new mongoose.Types.ObjectId() });
  const res = await request(app).get(`${API}/coupons/storefront/available`).set("Host", ctx.host);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.some((coupon) => coupon.code === "PUBLIC1"));
  assert.ok(!res.body.data.some((coupon) => coupon.code === "SAVE10"));
  const products = await request(app).get(`${API}/products/tiles?page=1&limit=10&category_ids=${ctx.categoryId}`).set("Host", ctx.host);
  assert.equal(products.status, 200, JSON.stringify(products.body));
  assert.equal(products.body.data.length, 1);
  assert.equal(products.body.data[0].category.name, "Coupon Category");
  assert.equal(products.body.data[0].brand.name, "Coupon Brand");
});

test("concurrent redemption respects a one-use cap and cancellation reverses usage", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const admin = new mongoose.Types.ObjectId();
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "RACE1", name: "One use", type: "fixed", value: 25, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), usageLimit: 1, perCustomerLimit: 1, visibility: "private", isActive: true, isArchived: false, usageCount: 0, createdBy: admin });
  const results = await Promise.all([place("RACE1", ctx.userToken, ctx.addressId), place("RACE1", ctx.secondUserToken, ctx.secondAddressId)]);
  const success = results.filter((r) => r.status === 201);
  assert.equal(success.length, 1, JSON.stringify(results.map((r) => [r.status, r.body.code, r.body.message])));
  const rejected = results.find((r) => r.status !== 201);
  assert.equal(rejected.status, 400);
  assert.equal(rejected.body.code, "COUPON_USAGE_LIMIT");
  const raceOrderId = success[0].body.data._id;
  assert.equal((await Coupon.collection.findOne({ code: "RACE1" })).usageCount, 1);
  const cancelled = await request(app).patch(`${API}/orders/admin/${raceOrderId}/status`).set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`).send({ status: "cancelled", cancel_reason: "coupon test" });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal((await Coupon.collection.findOne({ code: "RACE1" })).usageCount, 0);
  assert.equal((await CouponUsage.collection.findOne({ order_id: new mongoose.Types.ObjectId(raceOrderId) })).status, "reversed");
});

test("removing a coupon leaves the order undiscounted", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const res = await request(app).post(`${API}/orders`).set("Host", ctx.host).set("X-Auth-Aud", "user").set("Authorization", `Bearer ${ctx.userToken}`).send({ items: cart(), address_id: String(ctx.addressId), payment_method: "cod", shipping_method: "standard" });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.coupon?.code || "", "");
  assert.equal(res.body.data.coupon_discount_minor || 0, 0);
  assert.equal(res.body.data.total, res.body.data.subtotal + res.body.data.shipping + res.body.data.tax);
});

test("admin coupon APIs create, inspect, update, toggle, report history, and archive within the store", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  const api = () => {
    const auth = (req) => req.set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`);
    return { get: (path) => auth(request(app).get(path)), post: (path) => auth(request(app).post(path)), patch: (path) => auth(request(app).patch(path)), delete: (path) => auth(request(app).delete(path)) };
  };
  const create = await api().post(`${API}/coupons`).send({ code: "ADMIN10", name: "Admin test", type: "percentage", value: 10, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), isActive: true });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const id = create.body.data._id;
  assert.equal(String(create.body.data.storeId), String(ctx.storeId));
  assert.equal(create.body.data.visibility, "public");
  const duplicate = await api().post(`${API}/coupons`).send({ code: "ADMIN10", name: "Duplicate", type: "fixed", value: 5, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000) });
  assert.equal(duplicate.status, 409);
  assert.equal((await api().get(`${API}/coupons/${id}`)).status, 200);
  assert.equal((await api().get(`${API}/coupons/${id}/redemptions`)).status, 200);
  assert.equal((await api().get(`${API}/coupons/analytics`)).status, 200);
  assert.ok((await api().get(`${API}/coupons/options/targets?type=products`)).body.data.length >= 1);
  const searchedTargets = await api().get(`${API}/coupons/options/targets?type=products&search=Coupon%20Product`);
  assert.ok(searchedTargets.body.data.some((target) => target.name === "Coupon Product"));
  assert.ok((await api().get(`${API}/coupons/options/targets?type=brands`)).body.data.length >= 1);
  const brandCoupon = await api().post(`${API}/coupons`).send({ code: "BRAND10", name: "Brand test", type: "fixed", value: 10, applyTo: "brands", brandIds: [String(ctx.brandId)], startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), visibility: "private", isActive: true });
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
  await Coupon.collection.insertOne({ _id: foreignId, storeId: ctx.storeBId, code: "ADMIN10", name: "Other tenant", type: "fixed", value: 1, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), isActive: true, isArchived: false, usageCount: 0, perCustomerLimit: 1, createdBy: new mongoose.Types.ObjectId() });
  assert.equal((await api().get(`${API}/coupons/${foreignId}`)).status, 404);
  assert.equal((await api().patch(`${API}/coupons/${foreignId}`).send({ name: "Tamper" })).status, 404);
  assert.equal((await Coupon.collection.findOne({ _id: foreignId })).name, "Other tenant");
});

test("refunding a paid coupon order reverses its usage once", async (t) => {
  if (!ctx) return t.skip("MongoDB unavailable");
  await Coupon.collection.insertOne({ _id: new mongoose.Types.ObjectId(), storeId: ctx.storeId, code: "REFUND1", name: "Refund test", type: "fixed", value: 20, applyTo: "all", startDate: new Date(Date.now() - 1000), endDate: new Date(Date.now() + 86400000), usageLimit: 2, perCustomerLimit: 2, visibility: "private", isActive: true, isArchived: false, usageCount: 0, createdBy: new mongoose.Types.ObjectId() });
  const placed = await place("REFUND1"); assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const id = placed.body.data._id;
  const admin = () => ({ patch: (path) => request(app).patch(path).set("Host", ctx.host).set("X-Auth-Aud", "admin").set("Authorization", `Bearer ${ctx.adminToken}`) });
  const paid = await admin().patch(`${API}/orders/admin/${id}/payment`).send({ status: "paid" });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const refund = await admin().patch(`${API}/orders/admin/${id}/payment`).send({ status: "refunded" });
  assert.equal(refund.status, 200, JSON.stringify(refund.body));
  assert.equal((await Coupon.collection.findOne({ code: "REFUND1" })).usageCount, 0);
  assert.equal((await CouponUsage.collection.findOne({ order_id: new mongoose.Types.ObjectId(id) })).status, "reversed");
  const repeated = await admin().patch(`${API}/orders/admin/${id}/payment`).send({ status: "refunded" });
  assert.equal(repeated.status, 200);
  assert.equal((await Coupon.collection.findOne({ code: "REFUND1" })).usageCount, 0);
});

process.env.ROOT_DOMAIN = process.env.ROOT_DOMAIN || "root.test";
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Plan = require("../models/Plan");
const Store = require("../models/Store");
const SuperAdminActivity = require("../models/SuperAdminActivity");
const { checkPermission } = require("../middleware/checkPermission");
const superAdminController = require("../controllers/superAdminController");
const { runWithStore } = require("../utils/tenantContext");
const Product = require("../models/Product");
const { assertWithinLimit } = require("../utils/planLimits");

const chain = (value) => {
  const q = { select: () => q, lean: async () => value };
  q.then = (resolve, reject) => Promise.resolve(value).then(resolve, reject);
  return q;
};
const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

test("Plan stores module access and Store subscription stays optional for legacy records", () => {
  const plan = new Plan({ name: "Starter", slug: "starter", modules: { products: { enabled: true }, pos: { enabled: false } } });
  assert.equal(plan.modules.products.enabled, true);
  assert.equal(plan.modules.pos.enabled, false);
  const store = new Store({ store_name: "Legacy" });
  assert.equal(store.subscription, null);
  assert.equal(store.planId, null);
});

test("plan module denial is enforced by the existing backend permission middleware", async (t) => {
  const original = Plan.findById;
  t.after(() => { Plan.findById = original; });
  const id = new mongoose.Types.ObjectId();
  const req = { userType: "employee", user: { role: "admin", permissions: {} }, store: { _id: new mongoose.Types.ObjectId(), planId: id, subscription: { status: "active" } } };
  const invoke = async (plan) => {
    Plan.findById = () => chain(plan);
    const res = mockRes();
    let nexted = false;
    await checkPermission("products")(req, res, () => { nexted = true; });
    return { res, nexted };
  };
  const denied = await invoke({ modules: { products: { enabled: false } } });
  assert.equal(denied.nexted, false);
  assert.equal(denied.res.statusCode, 403);
  assert.equal(denied.res.body.code, "PLAN_MODULE_DISABLED");
  const allowed = await invoke({ modules: { products: { enabled: true } } });
  assert.equal(allowed.nexted, true);

  Plan.findById = () => chain({ modules: { discounts: { enabled: true }, coupons: { enabled: false } } });
  const couponReq = { ...req, originalUrl: "/api/coupons/admin/all" };
  const couponRes = mockRes();
  let couponNexted = false;
  await checkPermission("discounts")(couponReq, couponRes, () => { couponNexted = true; });
  assert.equal(couponNexted, false);
  assert.equal(couponRes.body.module, "coupons");
});

test("pending and expired subscription states block protected API access", async (t) => {
  const original = Plan.findById;
  t.after(() => { Plan.findById = original; });
  Plan.findById = () => chain({ modules: { products: { enabled: true } } });
  const req = { userType: "employee", user: { role: "admin", permissions: {} }, store: { planId: new mongoose.Types.ObjectId(), subscription: { status: "pending_payment" } } };
  const res = mockRes();
  let nexted = false;
  await checkPermission("products")(req, res, () => { nexted = true; });
  assert.equal(nexted, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "SUBSCRIPTION_INACTIVE");
});

test("manual assignment activates plans and calculates dates from the billing interval", async (t) => {
  const originals = { storeFind: Store.findById, planFind: Plan.findById, activityCreate: SuperAdminActivity.create };
  t.after(() => { Store.findById = originals.storeFind; Plan.findById = originals.planFind; SuperAdminActivity.create = originals.activityCreate; });
  const store = { _id: new mongoose.Types.ObjectId(), store_name: "Test Shop", planId: null, save: async () => {} };
  const planId = new mongoose.Types.ObjectId();
  let plan = { _id: planId, name: "Free", status: "active", price: 0, currency: "PKR", billingInterval: "monthly", limits: {}, features: {}, modules: {}, toObject() { return this; } };
  Store.findById = async () => store;
  Plan.findById = async () => plan;
  SuperAdminActivity.create = async () => ({});
  const invoke = async (body) => { const res = mockRes(); res.status = (code) => { res.statusCode = code; return res; }; await superAdminController.assignStorePlan({ params: { id: String(store._id) }, body: { planId: String(planId), ...body }, superAdmin: { _id: new mongoose.Types.ObjectId() } }, res); return res; };
  const free = await invoke({});
  assert.equal(free.statusCode, 200);
  assert.equal(store.subscription.status, "active");
  assert.equal(store.subscription.paymentStatus, "not_required");
  assert.ok(store.subscription.startDate instanceof Date);
  const expectedMonthlyEnd = new Date(store.subscription.startDate);
  const day = expectedMonthlyEnd.getDate();
  expectedMonthlyEnd.setDate(1);
  expectedMonthlyEnd.setMonth(expectedMonthlyEnd.getMonth() + 1);
  expectedMonthlyEnd.setDate(Math.min(day, new Date(expectedMonthlyEnd.getFullYear(), expectedMonthlyEnd.getMonth() + 1, 0).getDate()));
  assert.equal(store.subscription.endDate.getTime(), expectedMonthlyEnd.getTime());
  plan = { ...plan, name: "Professional", price: 2999 };
  const paid = await invoke({});
  assert.equal(paid.statusCode, 200);
  assert.equal(store.subscription.status, "active");
  assert.equal(store.subscription.paymentStatus, "paid");
  assert.ok(store.subscription.paymentVerifiedAt instanceof Date);
  assert.match(paid.body.message, /Subscription is active/);
});

test("subscription can be deactivated and reactivated only while paid and unexpired", async (t) => {
  const originals = { storeFind: Store.findById, activityCreate: SuperAdminActivity.create };
  t.after(() => { Store.findById = originals.storeFind; SuperAdminActivity.create = originals.activityCreate; });
  const store = {
    _id: new mongoose.Types.ObjectId(),
    store_name: "Toggle Shop",
    planId: new mongoose.Types.ObjectId(),
    subscription: { status: "active", paymentStatus: "paid", endDate: new Date(Date.now() + 86400000) },
    save: async () => {},
  };
  Store.findById = async () => store;
  SuperAdminActivity.create = async () => ({});
  const invoke = async (action) => {
    const res = mockRes();
    await superAdminController.updateSubscription({ params: { id: String(store._id) }, body: { action }, superAdmin: { _id: new mongoose.Types.ObjectId() } }, res);
    return res;
  };

  const deactivated = await invoke("deactivate");
  assert.equal(deactivated.statusCode, 200);
  assert.equal(store.subscription.status, "suspended");
  assert.match(deactivated.body.message, /deactivated/);

  const activated = await invoke("activate");
  assert.equal(activated.statusCode, 200);
  assert.equal(store.subscription.status, "active");
  assert.match(activated.body.message, /activated/);

  store.subscription.status = "suspended";
  store.subscription.endDate = new Date(Date.now() - 86400000);
  const expired = await invoke("activate");
  assert.equal(expired.statusCode, 400);
  assert.equal(store.subscription.status, "suspended");
});

test("resource limits reject creation at the cap and allow usage below it", async (t) => {
  const originals = { storeFind: Store.findById, planFind: Plan.findById, productCount: Product.countDocuments };
  t.after(() => { Store.findById = originals.storeFind; Plan.findById = originals.planFind; Product.countDocuments = originals.productCount; });
  const storeId = new mongoose.Types.ObjectId();
  Store.findById = () => chain({ planId: new mongoose.Types.ObjectId(), subscription: { status: "active" } });
  Plan.findById = () => chain({ name: "Starter", limits: { maxProducts: 1 }, modules: { products: { enabled: true } } });
  Product.countDocuments = async () => 1;
  const blocked = await runWithStore(storeId, () => assertWithinLimit("products"));
  assert.equal(blocked.code, "PLAN_LIMIT_REACHED");
  Product.countDocuments = async () => 0;
  const allowed = await runWithStore(storeId, () => assertWithinLimit("products"));
  assert.equal(allowed, null);
});

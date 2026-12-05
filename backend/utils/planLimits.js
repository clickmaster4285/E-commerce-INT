const Plan = require("../models/Plan");
const Store = require("../models/Store");
const Product = require("../models/Product");
const Employee = require("../models/Employee");
const Order = require("../models/Order");
const ChatConversation = require("../models/ChatConversation");
const Lead = require("../models/Lead");
const Quote = require("../models/Quote");
const Invoice = require("../models/Invoice");
const { getStoreId } = require("./tenantContext");

const KIND_META = {
  products: {
    limitKey: "maxProducts",
    label: "products",
    count: () => Product.countDocuments({}),
  },
  staff: {
    limitKey: "maxStaffAccounts",
    label: "staff accounts",
    count: () => Employee.countDocuments({}),
  },
  orders: { limitKey: "maxOrders", label: "orders", count: () => Order.countDocuments({}) },
  chats: { limitKey: "maxChats", label: "chats", count: () => ChatConversation.countDocuments({}) },
  leads: { limitKey: "maxLeads", label: "leads", count: () => Lead.countDocuments({}) },
  quotes: { limitKey: "maxQuotes", label: "quotes", count: () => Quote.countDocuments({}) },
  invoices: { limitKey: "maxInvoices", label: "invoices", count: () => Invoice.countDocuments({}) },
};

const KIND_MODULE = { products: "products", staff: "employees", orders: "orders", chats: "chats", leads: "leads", quotes: "quotes", invoices: "invoices" };

/** Store doc ya storeId se plan resolve — plan missing/null → null (no limits) */
async function resolveStorePlan(storeOrId) {
  let planId = null;
  if (storeOrId && typeof storeOrId === "object") {
    planId = storeOrId.planId?._id || storeOrId.planId || null;
    if (storeOrId.limits || storeOrId.features) return storeOrId; // already a plan-like doc
  } else if (storeOrId) {
    planId = storeOrId;
  }

  if (!planId) {
    const storeId = getStoreId();
    if (!storeId) return null;
    const store = await Store.findById(storeId).select("planId").lean();
    planId = store?.planId || null;
  }

  if (!planId) return null;
  return Plan.findById(planId).lean();
}

/**
 * Current tenant ke liye limit check.
 * kind: products | staff | orders | chats | leads | quotes | invoices
 * Returns null jab OK; warna { status, message } jo controller res me bhej de.
 */
async function assertWithinLimit(kind) {
  const meta = KIND_META[kind];
  if (!meta) return null;

  const storeId = getStoreId();
  if (!storeId) return null;

  const store = await Store.findById(storeId).select("planId subscription").lean();
  if (!store?.planId) return null;

  const state = store.subscription || {};
  if ((state.status && ["expired", "suspended", "cancelled", "pending_payment"].includes(state.status)) || (state.endDate && new Date(state.endDate) <= new Date())) {
    return { status: 403, code: "SUBSCRIPTION_INACTIVE", message: "This subscription is inactive. Contact the store owner or platform administrator." };
  }

  const plan = await Plan.findById(store.planId).select("name limits status modules").lean();
  if (!plan) return null;
  const moduleKey = KIND_MODULE[kind];
  if (moduleKey && plan.modules?.[moduleKey]?.enabled === false) return { status: 403, code: "PLAN_MODULE_DISABLED", message: `Your plan does not include ${moduleKey}.` };

  const cap = plan.limits?.[meta.limitKey];
  if (cap == null || !Number.isFinite(Number(cap))) return null; // unlimited

  const max = Math.max(0, Math.floor(Number(cap)));
  const used = await meta.count();
  if (used < max) return null;

  return {
    status: 403,
    code: "PLAN_LIMIT_REACHED",
    message: `Your "${plan.name}" plan allows up to ${max} ${meta.label}. Upgrade the plan to add more.`,
  };
}

module.exports = { resolveStorePlan, assertWithinLimit };

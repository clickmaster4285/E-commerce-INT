const { OWNER_ROLE, ADMIN_ROLES, STAFF_ROLES, ASSIGNABLE_ROLES, isOwnerRole, isAdminRole, isStaffRole } = require("../utils/roles");
/**
 * Unified Permission Middleware
 * Compatible with separated User/Employee architecture
 */

// Customer (userType "user") bhi isi middleware se guzarta hai sirf apni profile
// ke liye (PUT /users/profile, /users/password). Baaki har key staff ki hai —
// pehle customer ke paas permissions object hi nahi tha → `=== false` kabhi
// true nahi hota tha aur customer token admin APIs par chal jata tha.
const CUSTOMER_ALLOWED_KEYS = new Set(["profile"]);

// `order` / `orders` — purane records me dono keys ho sakti hain (§5.4)
const PERMISSION_ALIASES = {
  order: "orders",
  orders: "order",
};

const resolvePermissionValue = (permissions, permissionKey) => {
  if (!permissions || typeof permissions !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(permissions, permissionKey)) {
    return permissions[permissionKey];
  }
  const alias = PERMISSION_ALIASES[permissionKey];
  if (alias && Object.prototype.hasOwnProperty.call(permissions, alias)) {
    return permissions[alias];
  }
  return undefined;
};

const routeModuleKey = (req, fallback) => {
  const path = String(req?.originalUrl || req?.path || "").split("?")[0];
  const routes = [
    ["/newsletter", "subscribers"], ["/contact", "messages"], ["/chats", "chats"],
    ["/coupons", "coupons"], ["/deals", "deals"], ["/banners", "banners"],
    ["/pages", "pages"], ["/theme", "storeEditor"], ["/pos", "pos"],
    ["/toggle-featured", "featuredProducts"], ["/bulk-featured", "featuredProducts"],
    ["/terms-conditions", "terms"],
    ["/products", "products"], ["/brands", "brands"], ["/categories", "categories"],
    ["/attributes", "attributes"], ["/reviews", "reviews"], ["/stock", "manageStock"],
    ["/orders", "orders"], ["/discounts", "discounts"], ["/quotes", "quotes"],
    ["/invoices", "invoices"], ["/leads", "leads"], ["/customers", "customers"],
    ["/employees", "employees"], ["/shipping", "shipping"], ["/vendors", "vendors"],
    ["/purchase-orders", "purchaseOrders"], ["/finance", "finance"], ["/loyalty", "loyalty"],
  ];
  const match = routes.find(([prefix]) => path.includes(prefix));
  return match?.[1] || fallback;
};

// ----------------------------------------------------------
// hasPermission — ek jagah semantics (requirePermission + controllers dono use karein)
//   mode "denyFalse"   (default): admin always; baqi sirf tab block jab value === false
//                      (undefined / missing = allow, legacy records).
//   mode "requireTrue" (finance, store-edit jaise sensitive keys): admin always; baqi
//                      ko value === true chahiye, missing/false = deny.
// ----------------------------------------------------------
const hasPermission = (user, permissionKey, mode = "denyFalse") => {
  if (!user) return false;
  if (isAdminRole(user.role)) return true;
  const value = resolvePermissionValue(user.permissions, permissionKey);
  return mode === "requireTrue" ? value === true : value !== false;
};

// ✅ Specific permission check — requirePermission(key, { mode, message })
const requirePermission = (permissionKey, { mode = "denyFalse", message } = {}) => {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (req.userType !== "employee") {
      if (CUSTOMER_ALLOWED_KEYS.has(permissionKey)) return next();
      return res.status(403).json({
        success: false,
        message: "Access denied. Staff account required.",
      });
    }

    // Admin bypass + denyFalse (undefined = allow, legacy) / requireTrue (sirf true)
    if (!hasPermission(req.user, permissionKey, mode)) {
      return res.status(403).json({
        success: false,
        message: message || `Access denied. You don't have '${permissionKey}' permission. Please contact an administrator.`,
      });
    }

    try {
      const { resolveStorePlan } = require("../utils/planLimits");
      const plan = await resolveStorePlan(req.store || null);
      if (plan) {
        const state = req.store?.subscription || {};
        const expired = state.endDate && new Date(state.endDate) <= new Date();
        const subscriptionBlocked = (state.status && ["expired", "suspended", "cancelled", "pending_payment"].includes(state.status)) || expired;
        if (subscriptionBlocked) return res.status(403).json({ success: false, code: "SUBSCRIPTION_INACTIVE", message: "This subscription is inactive. Contact the store owner or platform administrator." });
        const moduleAliases = { order: "orders", attribute: "attributes", store: "storeInfo", storeEditor: "storeEditor", featuredProducts: "featuredProducts", employees: "employees", finance: "finance", loyalty: "loyalty", customers: "customers", discounts: "discounts", leads: "leads", quotes: "quotes", invoices: "invoices", purchaseOrders: "purchaseOrders", manageStock: "manageStock", products: "products", brands: "brands", categories: "categories", banners: "banners", shipping: "shipping", vendors: "vendors", pos: "pos" };
        const termsFields = ["terms_conditions", "quote_terms_conditions", "invoice_terms_conditions", "quote_terms_translations", "invoice_terms_translations"];
        const isTermsUpdate = permissionKey === "store" && req.method !== "GET" && termsFields.some((field) => Object.prototype.hasOwnProperty.call(req.body || {}, field));
        const moduleKey = isTermsUpdate ? "terms" : routeModuleKey(req, moduleAliases[permissionKey] || (permissionKey === "orders" ? "orders" : permissionKey));
        const module = plan.modules?.[moduleKey];
        if (module?.enabled === false || ((moduleKey === "pos" || moduleKey === "storeEditor") && plan.features?.[moduleKey] === false)) return res.status(403).json({ success: false, code: "PLAN_MODULE_DISABLED", module: moduleKey, message: `Your plan does not include ${moduleKey}.` });
      }
      return next();
    } catch (error) { return next(error); }
  };
};

// Purana naam — behavior same (denyFalse)
const checkPermission = (permissionKey) => requirePermission(permissionKey);

// ✅ Role-based check (admin + manager + staff)
const staffPermissionCheck = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  const role = req.user.role?.toLowerCase();
  if (isStaffRole(role)) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: "Access denied. Only admin, manager and staff can perform this action.",
  });
};

module.exports = {
  checkPermission,
  staffPermissionCheck,
  requirePermission,
  hasPermission,
  resolvePermissionValue,
};

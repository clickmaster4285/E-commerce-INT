const mongoose = require("mongoose");
const { slugifySubdomain, RESERVED_SUBDOMAINS } = require("../utils/tenantHost");
const tenantScope = require("../utils/tenantScopePlugin");

const subscriptionSchema = new mongoose.Schema({
  status: { type: String, enum: ["active", "trial", "expired", "suspended", "cancelled", "pending_payment"], default: "pending_payment" },
  startDate: { type: Date, default: null },
  endDate: { type: Date, default: null },
  price: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: "PKR", trim: true, uppercase: true },
  billingInterval: { type: String, default: "monthly" },
  paymentStatus: { type: String, enum: ["not_required", "pending", "paid", "failed", "refunded"], default: "pending" },
  paymentVerifiedAt: { type: Date, default: null },
  paymentSource: { type: String, enum: ["manual", "gateway"], default: "manual" },
  paymentReference: { type: String, default: "", trim: true },
  internalNotes: { type: String, default: "", trim: true, maxlength: 2000 },
  assignedAt: { type: Date, default: null },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "SuperAdmin", default: null },
}, { _id: false });

const storeSchema = new mongoose.Schema({
  store_name: { type: String, default: "My Professional Store" },
  tagline: { type: String, default: "Welcome to our store" },

  // ── Multi-tenant domains ──
  // subdomain:    "alistore" → alistore.<ROOT_DOMAIN>  (dev: alistore.192.168.88.35.nip.io:3000)
  // customDomain: "eastore.com" (sirf host, bina protocol/port) — domainVerified true hone par hi live
  subdomain: { type: String, lowercase: true, trim: true, default: undefined },
  customDomain: { type: String, lowercase: true, trim: true, default: undefined },
  domainVerified: { type: Boolean, default: false },
  domainVerifyToken: { type: String, default: "" },
  email: { type: String, default: "store@example.com" },
  phone: { type: String, default: "" },
  support_email: { type: String, default: "" },
  support_phone: { type: String, default: "" },
  
  // Address
  country: { type: String, default: "PK" },
  state: { type: String, default: "" },
  city: { type: String, default: "" },
  zip_code: { type: String, default: "" },
  address: { type: String, default: "" },
  description: { type: String, default: "" },
  business_category: { type: String, default: "" },
  business_type: { type: String, default: "" },

  // Business
  currency: { type: String, default: "PKR" },
  tax_rate: { type: Number, default: 0 },
  weight_unit: { type: String, default: "kg" },
  // IANA timezone for dashboard day buckets ($dateToString + range bounds)
  timezone: { type: String, default: "UTC", trim: true },
  store_status: { type: String, default: "open" }, // open, closed, maintenance
  maintenance_message: { type: String, default: "" },

  // Soft delete (optimizeplan.md §2.5) — hard delete orphans products/orders
  is_deleted: { type: Boolean, default: false, index: true },
  deleted_at: { type: Date, default: null },
  deletedby: { type: mongoose.Schema.Types.ObjectId, ref: "SuperAdmin", default: null },

  // Platform subscription plan (super-admin Plans module) — optional
  planId: { type: mongoose.Schema.Types.ObjectId, ref: "Plan", default: null, index: true },
  // Current subscription belongs to the store; lifecycle changes are recorded
  // in the existing super-admin activity log rather than a parallel ledger.
  subscription: { type: subscriptionSchema, default: null },
  
  // Branding
  logo: { 
    img_url: { type: String, default: "" },
    public_id: { type: String, default: "" } // Cloudinary use kar rahe hain toh
  },
  
  // SEO
  meta_title: { type: String, default: "" },
  meta_description: { type: String, default: "" },
  meta_keywords: { type: String, default: "" },
  
  // Social Links
  social_links: {
    facebook: { type: String, default: "" },
    instagram: { type: String, default: "" },
    twitter: { type: String, default: "" },
    whatsapp: { type: String, default: "" },
    youtube: { type: String, default: "" },
    tiktok: { type: String, default: "" },
  },
  
  // Legal
  return_policy: { type: String, default: "" },
  privacy_policy: { type: String, default: "" },
  terms_conditions: { type: String, default: "" },
  quote_terms_conditions: { type: String, default: "" },
  invoice_terms_conditions: { type: String, default: "" },
  quote_terms_translations: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  invoice_terms_translations: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },

  activity: [{
    action: { type: String, required: true },
    summary: { type: String, required: true },
    actorType: { type: String, enum: ["superadmin", "employee", "system"], default: "system" },
    actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actorName: { type: String, default: "System" },
    at: { type: Date, default: Date.now },
    details: { type: mongoose.Schema.Types.Mixed, default: null },
  }],

}, { timestamps: true });

// Unique sirf un docs par jahan field set hai (purane stores bina subdomain ke chal sakte hain)
storeSchema.index(
  { subdomain: 1 },
  { unique: true, partialFilterExpression: { subdomain: { $type: "string" } } },
);
storeSchema.index(
  { customDomain: 1 },
  { unique: true, partialFilterExpression: { customDomain: { $type: "string" } } },
);

/** store_name se ek free subdomain banata hai: "ali-store", "ali-store-2", ... */
storeSchema.statics.generateUniqueSubdomain = async function (name, excludeId = null) {
  let base = slugifySubdomain(name);
  if (base.length < 3 || RESERVED_SUBDOMAINS.has(base)) base = `store-${base || "new"}`.replace(/-+$/, "");
  base = base.slice(0, 55).replace(/-+$/, "");

  for (let i = 1; i < 1000; i += 1) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const filter = { subdomain: candidate };
    if (excludeId) filter._id = { $ne: excludeId };
    // eslint-disable-next-line no-await-in-loop
    const taken = await this.exists(filter).setOptions({ skipTenantScope: true }); // subdomain uniqueness: saare stores me check
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
};

// Naya store (Store.create / new Store().save()) → khud subdomain mil jata hai
storeSchema.pre("validate", async function () {
  if (this.isNew && !this.subdomain) {
    this.subdomain = await this.constructor.generateUniqueSubdomain(this.store_name, this._id);
  }
  if (this.customDomain === "") this.customDomain = undefined;
});

// Store host par `Store.findOne()` / `findById()` sirf CURRENT store dete hain
// (purana single-store code jaise storeController / socket bina badle sahi store
// par kaam karta hai). Platform host (super admin) par saare stores.
storeSchema.plugin(tenantScope, { field: "_id", stamp: false });

// Naya store → uske apne default attributes (Attribute ab per-store hai).
// Sirf create par. Update (status, plan, profile) dubara seed nahi karta.
// Background me — signup / approval request iska intezar nahi karti.
//
// ⚠️ Transaction (withTx) ke andar create ho to seed COMMIT ke baad chalta hai,
// aur transaction ke session se BAHAR (transactionAsyncLocalStorage.exit). Warna
// seed queries usi session me chalti thin: ek error poora tx abort karta, driver
// callback retry karta, aur har retry par seed dobara → "Transaction aborted" loop.
function seedNewStore(storeId) {
  try {
    require("../services/storeStats").bumpPlatform({ stores: 1 });
  } catch (_) { /* fire-and-forget */ }
  const { seedAttributesForStore } = require("../services/seedAttributes");
  seedAttributesForStore(storeId)
    .then((result) => {
      console.log(`🌍 Attributes seeded for new store ${storeId} — created ${result?.created ?? 0}, updated ${result?.updated ?? 0}.`);
    })
    .catch((error) => {
      console.error("[store] attribute seed failed:", error.message);
    });
  // Default Role docs (Admin/Manager/Cashier/Staff) — §3.10
  require("../utils/seedRoles").seedRolesForStore(storeId)
    .then((roles) => {
      console.log(`🎭 Roles seeded for new store ${storeId} — ${roles?.length || 0} roles.`);
    })
    .catch((error) => {
      console.error("[store] role seed failed:", error.message);
    });
  // Default TaxClass (Standard 0%) + empty StoreSettings
  const { runWithStore } = require("../utils/tenantContext");
  runWithStore(storeId, async () => {
    const TaxClass = require("./TaxClass");
    await TaxClass.findOneAndUpdate(
      { name: "Standard" },
      { $setOnInsert: { name: "Standard", rate_bp: 0, inclusive: false } },
      { upsert: true },
    ).catch(() => {});
    const StoreSettings = require("./StoreSettings");
    await StoreSettings.findOneAndUpdate(
      {},
      { $setOnInsert: { tax: { rate: 0, inclusive: false } } },
      { upsert: true },
    ).catch(() => {});
  }).catch((error) => {
    console.error("[store] tax/settings seed failed:", error.message);
  });
}

// Transaction session se bahar chalao (Mongoose ALS session inherit na ho)
function outsideTx(fn) {
  const als = mongoose.transactionAsyncLocalStorage;
  return als ? als.exit(fn) : fn();
}

// Ek session par kai saves / tx retries → seed sirf ek baar (commit ke baad)
const pendingSeeds = new WeakMap(); // session → Set<storeId string>

storeSchema.pre("save", function () {
  this.$locals.wasNew = this.isNew;
});
storeSchema.post("save", function (doc) {
  const created = Boolean(this.$locals?.wasNew || doc?.$locals?.wasNew);
  const storeId = doc?._id || this._id;
  if (!created || !storeId) return;

  // withTx (ALS) me doc.$session() khali hota hai — session ALS store me hota hai
  const session = (doc || this).$session?.() || mongoose.transactionAsyncLocalStorage?.getStore()?.session;
  if (session && session.inTransaction?.()) {
    let ids = pendingSeeds.get(session);
    if (!ids) {
      ids = new Set();
      pendingSeeds.set(session, ids);
      // Session tx (retries samet) khatam hone par end hota hai. Commit hua ya
      // abort — DB se confirm karo ke store waqai bana, phir seed.
      session.once("ended", () => {
        const Store = mongoose.model("Store");
        outsideTx(() => {
          for (const id of ids) {
            Store.exists({ _id: id })
              .setOptions({ skipTenantScope: true })
              .then((exists) => { if (exists) seedNewStore(id); })
              .catch((error) => console.error("[store] seed check failed:", error.message));
          }
        });
      });
    }
    ids.add(String(storeId));
    return;
  }

  outsideTx(() => setImmediate(() => seedNewStore(storeId)));
});

module.exports = mongoose.model("Store", storeSchema);

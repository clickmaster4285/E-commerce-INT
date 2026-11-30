/* ==========================================================
   MOCK API SERVER — store editor "Load mock data" (storefront/mock/mode.js)
   ----------------------------------------------------------
   userHttp ka axios adapter: storefront ki har API call yahan aati hai aur
   asli backend jaisa JSON (same shapes) memory se milta hai. Network par
   kuch NAHI jata — sirf ye read-only calls asli backend se (PASSTHROUGH):
   store info, theme, custom pages (seller ka asli store naam / design).

   Writes (cart, wishlist, addresses, orders, reviews) is tab ki
   sessionStorage me ("sf-mock-server") — preview reload par bhi rehte hain,
   "Mock data" off karne par saaf. Order asal me kabhi nahi banta.

   Response shapes = backend controllers (product, deal, order, address,
   review, shipping, loyalty, user). Backend shape badle to yahan bhi.
   ========================================================== */

import axios, { AxiosError } from "axios";
import { alignBackendUrl } from "@/lib/tenantHost";
import {
  MOCK_BANNERS,
  MOCK_BRANDS,
  MOCK_CATEGORIES,
  MOCK_CUSTOMER,
  MOCK_DEALS,
  MOCK_PRODUCTS,
  MOCK_REVIEWERS,
  MOCK_REVIEW_TEXTS,
  daysFromNow,
  mockId,
} from "./catalog";

const STATE_KEY = "sf-mock-server";
const NOT_AVAILABLE = "Not available while the store preview shows mock data.";

// ── Asli backend (sirf read-only allowlist) ──
const PASSTHROUGH = [/^\/store\/public$/, /^\/theme\//, /^\/pages\//];
const rawHttp = axios.create({ withCredentials: true, timeout: 15000 });
const apiBase = () => alignBackendUrl((process.env.NEXT_PUBLIC_SERVERURL || "").trim().replace(/\/+$/, "") || null);
const passthrough = (cfg) =>
  rawHttp.request({
    url: cfg.url,
    method: cfg.method,
    params: cfg.params,
    baseURL: apiBase(),
    headers: { "X-Auth-Aud": "user" },
  });

// ── Store currency → prices scale (PKR store me "79" nahi) ──
const CURRENCY_SCALE = { PKR: 280, INR: 85, BDT: 120, LKR: 300, NPR: 135, AED: 3.7, SAR: 3.75, QAR: 3.65, TRY: 35, CNY: 7, JPY: 150, AUD: 1.5, CAD: 1.4, EGP: 48 };
let storePromise = null;
const loadStore = () => {
  if (!storePromise) {
    storePromise = passthrough({ url: "/store/public", method: "get" })
      .then((res) => res.data?.data || {})
      .catch(() => ({}));
  }
  return storePromise;
};

const nice = (base, scale) => {
  const v = base * scale;
  if (scale === 1) return base;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  const r = Math.round(v / step) * step;
  return step >= 10 ? r - 1 : r;
};

const img = (file) => `${window.location.origin}/mock/${file}`;
const iso = (daysAgo) => daysFromNow(-daysAgo);

// Variant picker ka naam (product page attributes se banata hai)
const OPTION_NAME = { 1: "Color", 4: "Kit", 5: "Size", 6: "Size", 10: "Color", 14: "Size", 17: "Frame", 21: "Memory", 22: "Storage" };

// ==========================================================
// WORLD — catalog + store currency se sab documents (ek baar)
// ==========================================================
let worldPromise = null;
const getWorld = () => {
  if (!worldPromise) worldPromise = loadStore().then(buildWorld);
  return worldPromise;
};

function buildWorld(store) {
  const scale = CURRENCY_SCALE[String(store?.currency || "").toUpperCase()] || 1;
  const catById = {};
  const categories = MOCK_CATEGORIES.map((c) => {
    const doc = { _id: c._id, category_code: c.category_code, name: c.name, description: c.description, translations: {}, parent_category_id: null, is_active: true, created_at: iso(60) };
    catById[c.n] = doc;
    return doc;
  });
  const brandById = {};
  const brands = MOCK_BRANDS.map((b) => {
    const doc = {
      _id: b._id,
      brand_code: b.brand_code,
      name: b.name,
      description: b.description,
      translations: {},
      logo: { img_url: img(b.image), img_size: 0, mimeType: "image/webp", width: 300, height: 300 },
      country: b.country,
      is_active: true,
      created_at: iso(90),
      updated_at: iso(90),
    };
    brandById[b.n] = doc;
    return doc;
  });

  const products = MOCK_PRODUCTS.map((p) => {
    const cat = catById[p.categoryN];
    const brand = brandById[p.brandN];
    const images = p.images.map((file) => ({ img_url: img(file), img_size: 0, mimeType: "image/webp", width: 800, height: 800 }));
    const option = OPTION_NAME[p.n];
    const variants = p.variants.map((v) => ({
      _id: v._id,
      product_id: p._id,
      sku: v.sku,
      title: v.title,
      translations: { title: {} },
      description: v.title,
      selling_price: nice(v.basePrice, scale),
      quantity: v.quantity,
      attributes: p.hasVariants && option ? { [option]: { [option]: v.title } } : {},
      status: "active",
      tags: [],
      images,
      created_at: iso(p.createdDaysAgo),
      updated_at: iso(p.createdDaysAgo),
    }));
    return {
      _id: p._id,
      name: p.name,
      category_id: { _id: cat._id, category_code: cat.category_code, name: cat.name, description: cat.description, translations: {}, is_active: true },
      brand_id: { _id: brand._id, brand_code: brand.brand_code, name: brand.name, description: brand.description, translations: {}, logo: brand.logo, country: brand.country, is_active: true },
      has_variants: p.hasVariants,
      tag_ids: [],
      description: p.description,
      translations: {},
      tax: 0,
      isPerishable: false,
      status: "active",
      is_featured: p.featured,
      featured_at: p.featured ? iso(p.createdDaysAgo) : null,
      is_deleted: false,
      storeId: "mock",
      images,
      created_at: iso(p.createdDaysAgo),
      updated_at: iso(p.createdDaysAgo),
      variants,
      price: Math.min(...variants.map((v) => v.selling_price)),
    };
  });

  const deals = MOCK_DEALS.map((d) => ({
    _id: d._id,
    name: d.name,
    description: d.description,
    translations: { name: {}, description: {} },
    code: "",
    priority: 10 - d.n,
    type: d.type,
    applyTo: d.applyTo,
    productIdsRaw: d.productNs.map((n) => products[n - 1]._id),
    categoryIdsRaw: d.categoryNs.map((n) => catById[n]._id),
    brandIdsRaw: [],
    discountValue: d.type === "fixed_amount" ? nice(d.discountValue, scale) : d.discountValue,
    buyQuantity: 0,
    getQuantity: 0,
    minQuantity: 1,
    bundlePrice: 0,
    bundleRule: { mode: "all", buyQuantity: 0, rewardType: "percentage", value: 0, freeProduct: null, freeQuantity: 1 },
    image: "",
    startDate: iso(2),
    endDate: daysFromNow(d.endsInDays),
    isActive: true,
    isFeatured: d.n === 1,
    createdAt: iso(2),
  }));

  const dealsFor = (p) =>
    deals.filter(
      (d) =>
        d.applyTo === "all" ||
        (d.applyTo === "product" && d.productIdsRaw.includes(p._id)) ||
        (d.applyTo === "category" && d.categoryIdsRaw.includes(p.category_id._id)),
    );
  const discountPct = {};
  for (const p of products) {
    let best = 0;
    for (const d of dealsFor(p)) {
      const pct = d.type === "percentage" ? d.discountValue : d.type === "fixed_amount" ? (d.discountValue / p.price) * 100 : 0;
      best = Math.max(best, pct);
    }
    discountPct[p._id] = Math.round(best);
  }

  const banners = MOCK_BANNERS.map((b) => ({
    _id: b._id,
    title: b.heading,
    translations: {},
    bannerType: "collection",
    status: "active",
    position: b.n,
    desktopImage: img(b.image),
    tabletImage: "",
    mobileImage: "",
    eyebrow: b.eyebrow,
    heading: b.heading,
    description: b.description,
    altText: b.heading,
    primaryButton: { text: b.button, linkType: "url", link: b.link },
    secondaryButton: { text: "", linkType: "none", link: "" },
    startDate: iso(3),
    endDate: daysFromNow(30),
    createdAt: iso(3),
    updatedAt: iso(3),
  }));

  const shippingConfig = {
    _id: mockId("5c", 1),
    standard: { fee: nice(5, scale), min_days: 2, max_days: 4 },
    express: { fee: nice(12, scale), min_days: 1, max_days: 2 },
    free_shipping_over: nice(100, scale),
    storeId: "mock",
  };

  return { store, scale, categories, brands, products, deals, dealsFor, discountPct, banners, shippingConfig };
}

// ==========================================================
// STATE — is tab ki mock writes (cart, wishlist, addresses, orders…)
// ==========================================================
let stateCache = null;
function getState(world) {
  if (stateCache) return stateCache;
  try {
    stateCache = JSON.parse(window.sessionStorage.getItem(STATE_KEY) || "null");
  } catch {
    stateCache = null;
  }
  if (!stateCache || typeof stateCache !== "object") {
    const store = world.store || {};
    stateCache = {
      seq: 1000,
      customer: { ...MOCK_CUSTOMER },
      cart: [],
      wishlist: [],
      addresses: [
        {
          _id: mockId("ad", 1),
          user_id: MOCK_CUSTOMER._id,
          country: store.country || "Pakistan",
          full_name: MOCK_CUSTOMER.name,
          street_address1: "123 Sample Street",
          street_address2: "",
          city: store.city || "Lahore",
          state: store.state || "Punjab",
          zip_code: store.zip_code || "54000",
          phone: MOCK_CUSTOMER.phone,
          delivery_instructions: "",
          is_default: true,
          storeId: "mock",
          created_at: iso(30),
          updated_at: iso(30),
        },
      ],
      orders: [],
      drafts: [],
      reviews: [],
    };
  }
  return stateCache;
}
const saveState = () => {
  try {
    window.sessionStorage.setItem(STATE_KEY, JSON.stringify(stateCache));
  } catch {
    // quota → sirf memory
  }
};
const nextId = (state, kind) => {
  state.seq += 1;
  return mockId(kind, state.seq);
};

// ==========================================================
// HELPERS
// ==========================================================
const csv = (v) =>
  String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
const pageOf = (q, defLimit = 24) => {
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(q.limit) || defLimit));
  return { page, limit };
};
const paginate = (list, page, limit) => {
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  return {
    items: list.slice((page - 1) * limit, page * limit),
    pagination: { total, page, limit, pages, hasNext: page < pages, hasPrev: page > 1 },
  };
};
const totalStock = (p) => p.variants.reduce((s, v) => s + (Number(v.quantity) || 0), 0);
const stockState = (p) => {
  const qty = totalStock(p);
  if (qty <= 0) return "out";
  return qty <= 5 ? "low" : "in";
};
const DISCOUNT_BANDS = [10, 20, 30, 50];

/** /products ke filters — skip = facet ki apni dimension (counts ke liye) */
function filterProducts(world, q, skip = null) {
  const search = String(q.search || "").trim().toLowerCase();
  const cats = skip === "category" ? [] : [...csv(q.category_ids), ...csv(q.category_id)];
  const brands = skip === "brand" ? [] : [...csv(q.brand_ids), ...csv(q.brand_id)];
  const ids = csv(q.ids);
  const stock = skip === "stock" ? [] : csv(q.stockStates);
  const dealIds = skip === "deal" ? [] : csv(q.dealIds);
  const bands = skip === "discount" ? [] : csv(q.discount).map(Number).filter(Number.isFinite);
  const minDiscount = num(q.minDiscount);
  const minPrice = num(q.minPrice);
  const maxPrice = num(q.maxPrice);
  const featured = q.featured === true || q.featured === "true" || q.featured === "1" || q.featured === 1;

  return world.products.filter((p) => {
    if (search && !`${p.name} ${p.description} ${p.category_id.name} ${p.brand_id.name}`.toLowerCase().includes(search)) return false;
    if (cats.length && !cats.includes(p.category_id._id)) return false;
    if (brands.length && !brands.includes(p.brand_id._id)) return false;
    if (ids.length && !ids.includes(p._id)) return false;
    if (stock.length && !stock.includes(stockState(p))) return false;
    if (dealIds.length && !world.dealsFor(p).some((d) => dealIds.includes(d._id))) return false;
    const pct = world.discountPct[p._id] || 0;
    if (bands.length && pct < Math.min(...bands)) return false;
    if (minDiscount !== null && pct < minDiscount) return false;
    if (minPrice !== null && p.price < minPrice) return false;
    if (maxPrice !== null && p.price > maxPrice) return false;
    if (featured && !p.is_featured) return false;
    return true;
  });
}

function sortProducts(world, list, sort) {
  const byNewest = (a, b) => (a.created_at < b.created_at ? 1 : -1);
  const out = [...list];
  switch (sort) {
    case "newest":
      return out.sort(byNewest);
    case "oldest":
      return out.sort((a, b) => -byNewest(a, b));
    case "price-asc":
      return out.sort((a, b) => a.price - b.price);
    case "price-desc":
      return out.sort((a, b) => b.price - a.price);
    case "discount-desc":
      return out.sort((a, b) => (world.discountPct[b._id] || 0) - (world.discountPct[a._id] || 0) || byNewest(a, b));
    default:
      // "featured": featured pehle, phir newest
      return out.sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || byNewest(a, b));
  }
}

const listItem = (p) => {
  const { images: _images, ...rest } = p;
  void _images;
  return rest;
};
const tileOf = (p) => ({
  _id: p._id,
  name: p.name,
  category_id: p.category_id._id,
  brand: { _id: p.brand_id._id, name: p.brand_id.name },
  price: p.price,
  totalStock: totalStock(p),
  image: p.images[0]?.img_url || "",
  variantCount: p.variants.length,
});

function reviewsFor(state, product) {
  // Har product ke deterministic sample reviews + is tab me likhe reviews
  const seed = MOCK_PRODUCTS.find((m) => m._id === product._id)?.n || 1;
  const samples = MOCK_REVIEW_TEXTS.slice(0, 2 + (seed % 3)).map(([rating, title, comment], i) => ({
    _id: mockId("4e", seed * 10 + i),
    rating,
    title,
    comment,
    images: [],
    videos: [],
    verifiedPurchase: true,
    created_at: iso(3 + i * 4 + seed),
    user: { name: MOCK_REVIEWERS[(seed + i) % MOCK_REVIEWERS.length], avatar: null },
    user_id: { name: MOCK_REVIEWERS[(seed + i) % MOCK_REVIEWERS.length], avatar: null },
    storeResponse: { message: i === 0 ? "Thank you for your review!" : "", responded_at: i === 0 ? iso(2) : null },
  }));
  const mine = state.reviews
    .filter((r) => r.product_id === product._id)
    .map((r) => ({ ...r, user: { name: state.customer.name, avatar: null }, user_id: { name: state.customer.name, avatar: null } }));
  return [...mine, ...samples];
}
const summaryOf = (reviews) => {
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews) dist[r.rating] = (dist[r.rating] || 0) + 1;
  const count = reviews.length;
  const avg = count ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : 0;
  return { avg, count, dist, distribution: { ...dist } };
};

const slimDeal = (world, d) => {
  const { productIdsRaw, categoryIdsRaw, brandIdsRaw, ...rest } = d;
  return {
    ...rest,
    productIds: productIdsRaw.map((id) => ({ _id: id, images: world.products.find((p) => p._id === id)?.images.slice(0, 1) || [] })),
    categoryIds: categoryIdsRaw.map((id) => ({ _id: id })),
    brandIds: brandIdsRaw.map((id) => ({ _id: id })),
  };
};
const dealProducts = (world, d) => world.products.filter((p) => world.dealsFor(p).some((x) => x._id === d._id));

const disabledProgram = {
  enabled: false,
  programName: "Rewards",
  earn: { enabled: false, pointsPerUnit: 1, spendUnit: 100, minOrderSubtotal: 0 },
  signupBonus: { enabled: false, points: 0 },
  redeem: { enabled: false, redeemPoints: 100, redeemValue: 10, minPoints: 100, maxPercent: 50 },
};

const profileOf = (state, world) => ({
  ...state.customer,
  username: "testcustomer",
  emailVerified: true,
  provider: "local",
  status: "active",
  role: "user",
  referralCode: "TEST123",
  avatar: null,
  dob: "",
  preferences: { emailNotifications: true, smsNotifications: true, productRecommendations: true },
  storeId: { _id: world.store?._id || "mock", store_name: world.store?.store_name || "", currency: world.store?.currency || "", subdomain: world.store?.subdomain || "" },
  is_deleted: false,
  created_at: iso(120),
  updated_at: iso(1),
});

const ADDRESS_FIELDS = ["country", "full_name", "street_address1", "street_address2", "city", "state", "zip_code", "phone", "delivery_instructions", "is_default"];
const pickAddress = (body) => Object.fromEntries(ADDRESS_FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
const setDefaultAddress = (state, id) => {
  for (const a of state.addresses) a.is_default = a._id === id;
};

function buildOrder(state, world, body) {
  const address = state.addresses.find((a) => a._id === body.address_id) || state.addresses[0] || {};
  const items = (Array.isArray(body.items) ? body.items : []).map((it, i) => {
    const qty = Math.max(1, Number(it.qty) || 1);
    const price = Number(it.displayPrice ?? it.price) || 0;
    const original = Number(it.originalPrice ?? it.regularPrice ?? it.price) || price;
    const freeItems = Number(it.freeItems) || 0;
    return {
      _id: mockId("0i", state.seq * 100 + i),
      product_id: it.id || it.productId || null,
      variant_id: it.variant_id || null,
      name: it.name || "",
      brand: it.brand || "",
      variantTitle: it.variantTitle || "",
      image: it.image || "",
      price,
      original_price: original,
      discount_name: "",
      savings: Math.max(0, (original - price) * qty),
      qty,
      deal_id: it.dealId || null,
      deal_type: it.dealType || "",
      deal_name: it.dealName || "",
      deal_buy_quantity: Number(it.dealBuyQuantity) || 0,
      deal_get_quantity: Number(it.dealGetQuantity) || 0,
      free_items: freeItems,
      payable_items: Number(it.payableItems) || Math.max(0, qty - freeItems),
      deal_savings: Number(it.dealSavings) || 0,
      bundle_id: it.bundleId || null,
      bundle_name: it.bundleName || "",
      bundle_price: Number(it.bundlePrice) || 0,
      bundle_savings: Number(it.bundleSavings) || 0,
    };
  });
  const subtotal = items.reduce((s, it) => s + it.price * it.payable_items, 0);
  const shipping = Math.max(0, Number(body.shipping) || 0);
  const now = new Date().toISOString();
  const _id = nextId(state, "0d");
  return {
    _id,
    order_number: `TEST-${state.seq}`,
    user_id: state.customer._id,
    checkout_draft_id: body.checkout_draft_id || null,
    items,
    address_snapshot: {
      full_name: address.full_name || "",
      phone: address.phone || "",
      country: address.country || "",
      street_address1: address.street_address1 || "",
      street_address2: address.street_address2 || "",
      city: address.city || "",
      state: address.state || "",
      zip_code: address.zip_code || "",
    },
    address_id: address._id || null,
    shipping_method: body.shipping_method || "standard",
    payment: { method: body.payment_method || "cod", status: "pending" },
    subtotal,
    shipping,
    tax: 0,
    loyalty_points_redeemed: 0,
    loyalty_discount: 0,
    loyalty_points_earned: 0,
    total: subtotal + shipping,
    currency: world.store?.currency || "PKR",
    status: "pending",
    notes: "",
    cancel_reason: "",
    translations: { notes: {}, cancel_reason: {} },
    deal_ids: [...new Set(items.map((it) => it.deal_id).filter(Boolean))],
    total_deal_savings: items.reduce((s, it) => s + it.deal_savings, 0),
    bundle_ids: [],
    total_bundle_savings: 0,
    storeId: "mock",
    created_at: now,
    updated_at: now,
  };
}

function shippingQuote(world, body) {
  const cfg = world.shippingConfig;
  const subtotal = Number(body?.subtotal) || 0;
  if (cfg.free_shipping_over > 0 && subtotal >= cfg.free_shipping_over) {
    return { fee: 0, free: true, reason: `Free shipping over ${cfg.free_shipping_over}`, config: cfg };
  }
  const method = body?.method === "express" ? "express" : "standard";
  return { fee: cfg[method].fee, free: false, reason: method === "express" ? "Express rate" : "Standard rate", config: cfg };
}

// ==========================================================
// ROUTES — [method, path regex, handler({ q, body, params, world, state })]
// handler → { status?, data } (status default 200)
// ==========================================================
const ok = (data, status = 200) => ({ status, data });
const fail = (status, message, extra = {}) => ({ status, data: { success: false, message, ...extra } });

const ROUTES = [
  // ── Catalog ──
  ["get", /^\/products$/, ({ q, world }) => {
    const { page, limit } = pageOf(q, 24);
    const list = sortProducts(world, filterProducts(world, q), q.sort);
    const { items, pagination } = paginate(list, page, limit);
    return ok({ products: items.map(listItem), pagination });
  }],
  ["get", /^\/products\/tiles$/, ({ q, world }) => {
    const { page, limit } = pageOf(q, 24);
    const list = sortProducts(world, filterProducts(world, q), q.sort);
    const { items, pagination } = paginate(list, page, limit);
    const data = items.map(tileOf);
    return ok({ success: true, data, products: data, pagination, meta: { page, limit, total: pagination.total, totalPages: pagination.pages } });
  }],
  ["get", /^\/products\/facets$/, ({ q, world }) => {
    const all = filterProducts(world, q);
    const countBy = (list, keyFn) => {
      const m = {};
      for (const p of list) for (const k of [].concat(keyFn(p))) m[k] = (m[k] || 0) + 1;
      return Object.entries(m).map(([_id, count]) => ({ _id, count }));
    };
    const prices = world.products.map((p) => p.price);
    const forCats = filterProducts(world, q, "category");
    const forStock = filterProducts(world, q, "stock");
    const forDisc = filterProducts(world, q, "discount");
    const forDeal = filterProducts(world, q, "deal");
    return ok({
      success: true,
      total: all.length,
      bounds: { min: Math.min(...prices), max: Math.max(...prices) },
      categories: countBy(forCats, (p) => p.category_id._id),
      categoryDirect: countBy(forCats, (p) => p.category_id._id),
      brands: countBy(filterProducts(world, q, "brand"), (p) => p.brand_id._id),
      stock: ["in", "low", "out"].map((id) => ({ id, count: forStock.filter((p) => stockState(p) === id).length })),
      discounts: DISCOUNT_BANDS.map((band) => ({ band, count: forDisc.filter((p) => (world.discountPct[p._id] || 0) >= band).length })),
      deals: countBy(forDeal, (p) => world.dealsFor(p).map((d) => d._id)),
    });
  }],
  ["get", /^\/products\/category-tiles$/, ({ world }) =>
    ok({
      success: true,
      data: world.categories.map((c) => {
        const list = world.products.filter((p) => p.category_id._id === c._id);
        return { ...c, count: list.length, fromPrice: Math.min(...list.map((p) => p.price)), image: list[0]?.images[0]?.img_url || null };
      }),
    })],
  ["get", /^\/products\/([^/]+)$/, ({ params, world, state }) => {
    const p = world.products.find((x) => x._id === params[0]);
    if (!p) return fail(404, "Product not found");
    return ok({ ...listItem(p), ratingSummary: summaryOf(reviewsFor(state, p)) });
  }],
  ["get", /^\/categories\/public$/, ({ world }) => ok({ success: true, data: world.categories, count: world.categories.length })],
  ["get", /^\/categories\/([^/]+)$/, ({ params, world }) => {
    const c = world.categories.find((x) => x._id === params[0]);
    return c ? ok({ success: true, data: c }) : fail(404, "Category not found");
  }],
  ["get", /^\/brands$/, ({ world }) => ok({ success: true, data: world.brands })],
  ["get", /^\/brands\/([^/]+)\/details$/, ({ params, world }) => {
    const b = world.brands.find((x) => x._id === params[0]);
    if (!b) return fail(404, "Brand not found");
    return ok({ success: true, data: { ...b, products: world.products.filter((p) => p.brand_id._id === b._id).map(listItem) } });
  }],
  ["get", /^\/brands\/([^/]+)$/, ({ params, world }) => {
    const b = world.brands.find((x) => x._id === params[0]);
    return b ? ok({ success: true, data: b }) : fail(404, "Brand not found");
  }],
  ["get", /^\/banners\/active$/, ({ world }) => ok({ success: true, data: world.banners })],
  ["get", /^\/deals\/active$/, ({ world }) => ok({ success: true, data: world.deals.map((d) => slimDeal(world, d)) })],
  ["get", /^\/deals\/active\/([^/]+)$/, ({ params, q, world }) => {
    const d = world.deals.find((x) => x._id === params[0]);
    if (!d) return fail(404, "Deal not found");
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(q.limit) || 20));
    const { items, pagination } = paginate(dealProducts(world, d), page, limit);
    const slim = slimDeal(world, d);
    return ok({
      success: true,
      data: {
        ...slim,
        productIds: d.productIdsRaw.map((id) => listItem(world.products.find((p) => p._id === id))),
        categoryIds: d.categoryIdsRaw.map((id) => {
          const c = world.categories.find((x) => x._id === id);
          return { _id: id, name: c?.name || "", code: c?.category_code || "" };
        }),
        resolvedProducts: items.map(listItem),
        totalProducts: pagination.total,
        currentPage: page,
        totalPages: pagination.pages,
        hasNext: pagination.hasNext,
      },
    });
  }],
  ["get", /^\/discounts\/public$/, () => ok({ success: true, data: [] })],
  ["get", /^\/bundles\/active$/, ({ q }) => {
    const { page, limit } = pageOf(q, 60);
    return ok({ success: true, data: [], pagination: { total: 0, page, limit, pages: 1, hasNext: false, hasPrev: false } });
  }],

  // ── Reviews ──
  ["get", /^\/reviews\/product\/([^/]+)$/, ({ params, q, world, state }) => {
    const p = world.products.find((x) => x._id === params[0]);
    if (!p) return ok({ success: true, summary: summaryOf([]), reviews: [], pagination: { total: 0, page: 1, limit: 10, pages: 1, hasNext: false, hasPrev: false } });
    let list = reviewsFor(state, p);
    const summary = summaryOf(list);
    if (q.rating) list = list.filter((r) => r.rating === Number(q.rating));
    if (q.sort === "high") list = [...list].sort((a, b) => b.rating - a.rating);
    if (q.sort === "low") list = [...list].sort((a, b) => a.rating - b.rating);
    const { page, limit } = pageOf(q, 10);
    const { items, pagination } = paginate(list, page, limit);
    return ok({ success: true, summary, reviews: items, pagination });
  }],
  ["get", /^\/reviews\/my$/, ({ state }) => ok({ success: true, reviews: state.reviews })],
  ["post", /^\/reviews$/, ({ body, state }) => {
    const productId = String(body.product_id || "");
    if (state.reviews.some((r) => r.product_id === productId)) return fail(409, "You already reviewed this product");
    const now = new Date().toISOString();
    const review = {
      _id: nextId(state, "4f"),
      product_id: productId,
      rating: Math.min(5, Math.max(1, Number(body.rating) || 5)),
      title: String(body.title || ""),
      comment: String(body.comment || ""),
      images: [],
      videos: [],
      status: "approved",
      verifiedPurchase: true,
      created_at: now,
      updated_at: now,
      storeResponse: { message: "", responded_at: null, responded_by_name: "" },
    };
    state.reviews.unshift(review);
    return ok({ success: true, message: "Review added", review: { ...review, user_id: { _id: state.customer._id, name: state.customer.name, avatar: null } } }, 201);
  }],
  ["put", /^\/reviews\/([^/]+)$/, ({ params, body, state }) => {
    const r = state.reviews.find((x) => x._id === params[0]);
    if (!r) return fail(404, "Review not found");
    if (body.rating !== undefined) r.rating = Math.min(5, Math.max(1, Number(body.rating) || r.rating));
    if (body.title !== undefined) r.title = String(body.title);
    if (body.comment !== undefined) r.comment = String(body.comment);
    r.updated_at = new Date().toISOString();
    return ok({ success: true, message: "Review updated", review: r });
  }],
  ["delete", /^\/reviews\/([^/]+)$/, ({ params, state }) => {
    state.reviews = state.reviews.filter((x) => x._id !== params[0]);
    return ok({ success: true, message: "Review deleted" });
  }],

  // ── Shipping ──
  ["get", /^\/shipping\/config$/, ({ world }) => ok({ success: true, data: world.shippingConfig })],
  ["get", /^\/shipping\/methods$/, () => ok({ success: true, data: [] })],
  ["get", /^\/shipping\/rules$/, () => ok({ success: true, data: [] })],
  ["post", /^\/shipping\/quote$/, ({ body, world }) => ok({ success: true, data: shippingQuote(world, body) })],

  // ── Loyalty (mock store me band) ──
  ["get", /^\/loyalty\/program$/, () => ok({ success: true, data: disabledProgram })],
  ["get", /^\/loyalty\/me$/, () =>
    ok({
      success: true,
      data: {
        program: disabledProgram,
        account: { balance: 0, pending: 0, lifetimeEarned: 0, lifetimeRedeemed: 0 },
        transactions: [],
        pagination: { total: 0, page: 1, limit: 1, pages: 1, hasNext: false, hasPrev: false },
      },
    })],
  ["get", /^\/loyalty\/referrals\/me$/, () =>
    ok({ success: true, data: { enabled: false, headline: "", referrerPoints: 0, friendPoints: 0, code: "TEST123", shareUrl: "", successfulReferrals: 0, pointsEarned: 0, recent: [] } })],
  ["post", /^\/loyalty\/me\/welcome\/claim$/, () => ok({ success: true, data: { claimed: false } })],

  // ── Test customer ──
  ["get", /^\/users\/profile$/, ({ state, world }) => ok({ success: true, user: profileOf(state, world) })],
  ["get", /^\/users\/me$/, ({ state, world }) => ok({ success: true, user: profileOf(state, world) })],
  ["put", /^\/users\/profile$/, ({ body, state }) => {
    for (const k of ["name", "phone"]) if (typeof body[k] === "string" && body[k].trim()) state.customer[k] = body[k].trim();
    return ok({ success: true, message: "Profile updated" });
  }],
  ["put", /^\/users\/phone$/, ({ body, state }) => {
    if (typeof body.phone === "string" && body.phone.trim()) state.customer.phone = body.phone.trim();
    return ok({ message: "Phone updated", phone: state.customer.phone });
  }],
  ["post", /^\/users\/(refresh-token|logout|change-password)$/, () => ok({ success: true, message: "OK" })],
  ["get", /^\/users\/wishlist\/ids$/, ({ state }) => ok({ success: true, ids: state.wishlist, count: state.wishlist.length })],
  ["put", /^\/users\/wishlist\/toggle$/, ({ body, state }) => {
    const id = String(body.product_id || "");
    const added = !state.wishlist.includes(id);
    state.wishlist = added ? [...state.wishlist, id] : state.wishlist.filter((x) => x !== id);
    return ok({ success: true, added, count: state.wishlist.length });
  }],
  ["get", /^\/users\/wishlist$/, ({ state, world }) =>
    ok({ success: true, wishlist: world.products.filter((p) => state.wishlist.includes(p._id)).map(listItem) })],

  // ── Checkout drafts ──
  ["get", /^\/users\/checkout-drafts$/, ({ state }) => ok({ success: true, drafts: state.drafts.filter((d) => d.status === "active").slice(0, 1) })],
  ["get", /^\/users\/checkout-drafts\/([^/]+)$/, ({ params, state }) => {
    const d = state.drafts.find((x) => x._id === params[0]);
    return d ? ok({ success: true, draft: d }) : fail(404, "Draft not found");
  }],
  ["post", /^\/users\/checkout-drafts$/, ({ body, state }) => {
    state.drafts = state.drafts.filter((d) => d.status !== "active");
    const draft = { ...body, _id: nextId(state, "df"), status: "active", saved: Boolean(body.saved), order_id: null, updatedAt: new Date().toISOString() };
    state.drafts.push(draft);
    return ok({ success: true, draft }, 201);
  }],
  ["put", /^\/users\/checkout-drafts\/([^/]+)$/, ({ params, body, state }) => {
    const d = state.drafts.find((x) => x._id === params[0]);
    if (!d) return fail(404, "Draft not found");
    Object.assign(d, body, { _id: d._id, updatedAt: new Date().toISOString() });
    return ok({ success: true, draft: d });
  }],
  ["delete", /^\/users\/checkout-drafts\/([^/]+)$/, ({ params, state }) => {
    state.drafts = state.drafts.filter((x) => x._id !== params[0]);
    return ok({ success: true, message: "Draft deleted" });
  }],

  // ── Cart ──
  ["get", /^\/cart$/, ({ state }) => ok({ success: true, data: state.cart })],
  ["put", /^\/cart$/, ({ body, state }) => {
    state.cart = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    return ok({ success: true, data: state.cart });
  }],

  // ── Addresses ──
  ["get", /^\/addresses$/, ({ state }) =>
    ok({ success: true, data: [...state.addresses].sort((a, b) => Number(b.is_default) - Number(a.is_default) || (a.created_at < b.created_at ? 1 : -1)) })],
  ["post", /^\/addresses$/, ({ body, state }) => {
    const fields = pickAddress(body);
    for (const k of ["full_name", "street_address1", "city", "state", "phone"]) {
      if (!String(fields[k] || "").trim()) return fail(400, `${k.replace(/_/g, " ")} is required`);
    }
    const now = new Date().toISOString();
    const address = { country: "Pakistan", street_address2: "", zip_code: "", delivery_instructions: "", ...fields, _id: nextId(state, "ad"), user_id: state.customer._id, is_default: Boolean(fields.is_default) || !state.addresses.length, storeId: "mock", created_at: now, updated_at: now };
    state.addresses.push(address);
    if (address.is_default) setDefaultAddress(state, address._id);
    return ok({ success: true, data: address }, 201);
  }],
  ["put", /^\/addresses\/([^/]+)\/default$/, ({ params, state }) => {
    const a = state.addresses.find((x) => x._id === params[0]);
    if (!a) return fail(404, "Address not found");
    setDefaultAddress(state, a._id);
    return ok({ success: true, data: a });
  }],
  ["put", /^\/addresses\/([^/]+)$/, ({ params, body, state }) => {
    const a = state.addresses.find((x) => x._id === params[0]);
    if (!a) return fail(404, "Address not found");
    Object.assign(a, pickAddress(body), { updated_at: new Date().toISOString() });
    if (body.is_default) setDefaultAddress(state, a._id);
    return ok({ success: true, data: a });
  }],
  ["delete", /^\/addresses\/([^/]+)$/, ({ params, state }) => {
    state.addresses = state.addresses.filter((x) => x._id !== params[0]);
    if (state.addresses.length && !state.addresses.some((a) => a.is_default)) state.addresses[0].is_default = true;
    return ok({ success: true, message: "Address deleted" });
  }],

  // ── Orders (sirf is tab ki memory — asli order kabhi nahi) ──
  ["post", /^\/orders$/, ({ body, state, world }) => {
    if (body.idempotency_key) {
      const prev = state.orders.find((o) => o.idempotency_key === body.idempotency_key);
      if (prev) return ok({ success: true, data: prev, replayed: true });
    }
    if (!Array.isArray(body.items) || !body.items.length) return fail(400, "Your cart is empty");
    const order = { ...buildOrder(state, world, body), idempotency_key: body.idempotency_key || null };
    state.orders.unshift(order);
    state.drafts = state.drafts.filter((d) => d._id !== body.checkout_draft_id);
    return ok({ success: true, data: order }, 201);
  }],
  ["get", /^\/orders\/my\/summary$/, ({ state }) => {
    const byStatus = {};
    for (const o of state.orders) byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    const total = state.orders.length;
    return ok({ success: true, data: { total, active: total - (byStatus.delivered || 0) - (byStatus.cancelled || 0), byStatus } });
  }],
  ["get", /^\/orders\/my$/, ({ q, state }) => {
    if (!q.limit) return ok({ success: true, data: state.orders });
    let list = state.orders;
    if (q.status && q.status !== "all" && q.status !== "draft") list = list.filter((o) => o.status === q.status);
    const search = String(q.search || "").trim().toLowerCase();
    if (search) list = list.filter((o) => o.order_number.toLowerCase().includes(search) || o.items.some((it) => it.name.toLowerCase().includes(search)));
    if (q.sort === "oldest") list = [...list].reverse();
    if (q.sort === "total_high") list = [...list].sort((a, b) => b.total - a.total);
    if (q.sort === "total_low") list = [...list].sort((a, b) => a.total - b.total);
    const { page, limit } = pageOf(q, 10);
    const { items, pagination } = paginate(list, page, limit);
    const counts = {};
    for (const o of state.orders) counts[o.status] = (counts[o.status] || 0) + 1;
    return ok({ success: true, data: items, pagination, counts, totalOrders: state.orders.length });
  }],
  ["get", /^\/orders\/([^/]+)$/, ({ params, state }) => {
    const o = state.orders.find((x) => x._id === params[0]);
    return o ? ok({ success: true, data: o }) : fail(404, "Order not found");
  }],
  ["put", /^\/orders\/([^/]+)\/edit$/, ({ params, body, state }) => {
    const o = state.orders.find((x) => x._id === params[0]);
    if (!o) return fail(404, "Order not found");
    const a = state.addresses.find((x) => x._id === body.address_id);
    if (a) {
      o.address_id = a._id;
      o.address_snapshot = { full_name: a.full_name, phone: a.phone, country: a.country, street_address1: a.street_address1, street_address2: a.street_address2, city: a.city, state: a.state, zip_code: a.zip_code };
    }
    o.updated_at = new Date().toISOString();
    return ok({ success: true, message: "Order updated", data: o });
  }],
  ["delete", /^\/orders\/([^/]+)$/, ({ params, state }) => {
    const o = state.orders.find((x) => x._id === params[0]);
    if (!o) return fail(404, "Order not found");
    o.status = "cancelled";
    o.cancel_reason = "Cancelled by customer";
    o.updated_at = new Date().toISOString();
    return ok({ success: true, message: "Order cancelled" });
  }],

  // ── Forms / chat (mock me koi asli message nahi) ──
  ["post", /^\/(newsletter\/subscribe|contact)$/, () => ok({ success: true, message: "Thanks! (mock data: nothing was sent)" })],
  ["get", /^\/chats\/guest\/mine$/, () => ok({ success: true, data: { conversation: null } })],
  ["get", /^\/chats\/mine$/, () => ok({ success: true, data: [] })],
];

// ==========================================================
// ADAPTER ENTRY (apis/axiosInstance.js)
// ==========================================================
function parseBody(data) {
  if (!data) return {};
  if (typeof FormData !== "undefined" && data instanceof FormData) return Object.fromEntries(data.entries());
  if (typeof data === "string") {
    try {
      return JSON.parse(data);
    } catch {
      return {};
    }
  }
  return typeof data === "object" ? data : {};
}

function toResponse(cfg, { status = 200, data }) {
  const response = { data, status, statusText: status < 400 ? "OK" : "Error", headers: {}, config: cfg, request: {} };
  if (status >= 400) {
    throw new AxiosError(data?.message || `Request failed with status code ${status}`, status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, cfg, {}, response);
  }
  return response;
}

export async function handleMockRequest(cfg) {
  const method = String(cfg.method || "get").toLowerCase();
  const url = new URL(cfg.url || "/", "http://mock.local");
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const q = { ...Object.fromEntries(url.searchParams.entries()), ...(cfg.params || {}) };

  if (method === "get" && PASSTHROUGH.some((re) => re.test(path))) return passthrough(cfg);

  const world = await getWorld();
  const state = getState(world);
  for (const [m, re, handler] of ROUTES) {
    if (m !== method) continue;
    const match = path.match(re);
    if (!match) continue;
    const result = handler({ q, body: parseBody(cfg.data), params: match.slice(1), world, state });
    if (method !== "get") saveState();
    return toResponse(cfg, result);
  }
  // Login / register / payments wagaira — mock me kuch asli nahi bhejte
  return toResponse(cfg, method === "get" ? fail(404, NOT_AVAILABLE) : fail(400, NOT_AVAILABLE));
}

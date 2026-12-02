const mongoose = require("mongoose");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const Product = require("../models/Product");
const Variant = require("../models/Variant");
const Category = require("../models/Category");
const Brand = require("../models/Brand");
const Discount = require("../models/Discount");
const Deal = require("../models/Deal");
const Bundle = require("../models/Bundle");
const { priceCheckout } = require("../services/pricing/checkout");
const { validateCoupon } = require("../services/couponService");

const fail = (res, error) => {
  const duplicate = error?.code === 11000;
  return res.status(error.status || (duplicate ? 409 : 500)).json({ success: false, code: error.code && typeof error.code === "string" ? error.code : duplicate ? "COUPON_CODE_EXISTS" : "COUPON_ERROR", message: duplicate ? "A coupon with this code already exists in this store." : error.message || "Unable to process coupon.", ...(error.details ? { details: error.details } : {}) });
};
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = (body) => {
  const data = {};
  for (const key of ["code", "name", "description", "type", "value", "maxDiscountAmount", "minOrderAmount", "buyQuantity", "getQuantity", "applyTo", "productIds", "categoryIds", "brandIds", "startDate", "endDate", "usageLimit", "perCustomerLimit", "visibility", "isActive"]) {
    if (body[key] !== undefined) data[key] = body[key];
  }
  if (data.code != null) data.code = String(data.code).trim().toUpperCase();
  for (const key of ["productIds", "categoryIds", "brandIds"]) if (data[key] !== undefined) data[key] = [...new Set((Array.isArray(data[key]) ? data[key] : []).map(String))];
  return data;
};

function validateInput(data) {
  if (data.code !== undefined && !/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(data.code)) throw Object.assign(new Error("Coupon code must be 3–40 letters, numbers, hyphens or underscores."), { status: 400 });
  if (data.name !== undefined && !String(data.name).trim()) throw Object.assign(new Error("Coupon name is required."), { status: 400 });
  if (data.type && !["percentage", "fixed", "free_shipping", "buy_x_get_y"].includes(data.type)) throw Object.assign(new Error("Unsupported coupon type."), { status: 400 });
  if (data.type === "percentage" && (!(Number(data.value) > 0) || Number(data.value) > 100)) throw Object.assign(new Error("Percentage must be greater than 0 and at most 100."), { status: 400 });
  if (data.type === "fixed" && !(Number(data.value) > 0)) throw Object.assign(new Error("Fixed discount must be greater than 0."), { status: 400 });
  if (data.type === "buy_x_get_y" && (!(Number(data.buyQuantity) > 0) || !(Number(data.getQuantity) > 0))) throw Object.assign(new Error("Buy X Get Y requires positive buy and get quantities."), { status: 400 });
  if (data.visibility && !["public", "private"].includes(data.visibility)) throw Object.assign(new Error("Visibility must be public or private."), { status: 400 });
  if (data.isActive !== undefined && typeof data.isActive !== "boolean") throw Object.assign(new Error("Active status must be true or false."), { status: 400 });
  if (data.applyTo && !["all", "products", "categories", "brands"].includes(data.applyTo)) throw Object.assign(new Error("Invalid coupon targeting."), { status: 400 });
  if (data.applyTo === "products" && (!data.productIds || !data.productIds.length)) throw Object.assign(new Error("Choose at least one product."), { status: 400 });
  if (data.applyTo === "categories" && (!data.categoryIds || !data.categoryIds.length)) throw Object.assign(new Error("Choose at least one category."), { status: 400 });
  if (data.applyTo === "brands" && (!data.brandIds || !data.brandIds.length)) throw Object.assign(new Error("Choose at least one brand."), { status: 400 });
  for (const key of ["productIds", "categoryIds", "brandIds"]) if (data[key]?.some((id) => !mongoose.isValidObjectId(id))) throw Object.assign(new Error("One or more selected targets are invalid."), { status: 400 });
  if (data.startDate && data.endDate && new Date(data.endDate) <= new Date(data.startDate)) throw Object.assign(new Error("Expiry must be later than the start date."), { status: 400 });
  for (const key of ["value", "maxDiscountAmount", "minOrderAmount", "buyQuantity", "getQuantity", "usageLimit", "perCustomerLimit"]) if (data[key] != null && (!Number.isFinite(Number(data[key])) || Number(data[key]) < 0)) throw Object.assign(new Error(key + " must be a non-negative number."), { status: 400 });
  for (const key of ["buyQuantity", "getQuantity", "usageLimit", "perCustomerLimit"]) if (data[key] != null && Number(data[key]) < 1) throw Object.assign(new Error(key + " must be at least 1."), { status: 400 });
  for (const key of ["startDate", "endDate"]) if (data[key] !== undefined && Number.isNaN(new Date(data[key]).getTime())) throw Object.assign(new Error(key + " must be a valid date."), { status: 400 });
}

async function validateTargetOwnership(data) {
    if (data.applyTo === "products" && data.productIds?.length) {
    const count = await Product.countDocuments({ _id: { $in: data.productIds }, is_deleted: { $ne: true } });
    if (count !== data.productIds.length) throw Object.assign(new Error("Selected products must belong to this store."), { status: 400 });
  }
  if (data.applyTo === "categories" && data.categoryIds?.length) {
    const count = await Category.countDocuments({ _id: { $in: data.categoryIds }, is_deleted: { $ne: true } });
    if (count !== data.categoryIds.length) throw Object.assign(new Error("Selected categories must belong to this store."), { status: 400 });
  }
  if (data.applyTo === "brands" && data.brandIds?.length) {
    const count = await Brand.countDocuments({ _id: { $in: data.brandIds }, is_deleted: { $ne: true } });
    if (count !== data.brandIds.length) throw Object.assign(new Error("Selected brands must belong to this store."), { status: 400 });
  }
}

exports.create = async (req, res) => {
  try {
    const data = pick(req.body || {}); validateInput(data); await validateTargetOwnership(data);
    if (!data.code || !data.name || !data.type || !data.startDate || !data.endDate) throw Object.assign(new Error("Code, name, type, start date, and expiry date are required."), { status: 400 });
    if (data.type === "free_shipping" || data.type === "buy_x_get_y") data.value = 0;
    if (data.visibility === undefined) data.visibility = "public";
    data.createdBy = req.user._id;
    const coupon = await Coupon.create(data);
    res.status(201).json({ success: true, data: coupon });
  } catch (error) { fail(res, error); }
};

exports.list = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1); const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter = { isArchived: false };
    const now = new Date();
    if (req.query.search) filter.$and = [{ $or: [{ code: { $regex: escapeRegex(req.query.search), $options: "i" } }, { name: { $regex: escapeRegex(req.query.search), $options: "i" } }] }];
    if (req.query.status === "active") Object.assign(filter, { isActive: true, startDate: { $lte: now }, endDate: { $gte: now } });
    if (req.query.status === "inactive") (filter.$and ||= []).push({ $or: [{ isActive: false }, { startDate: { $gt: now } }, { endDate: { $lt: now } }] });
    const [data, total, usage] = await Promise.all([
      Coupon.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Coupon.countDocuments(filter),
      CouponUsage.aggregate([{ $match: { status: "redeemed" } }, { $group: { _id: null, redemptions: { $sum: 1 }, discount: { $sum: "$discount_amount" } } }]),
    ]);
    const stats = { total: await Coupon.countDocuments({ isArchived: false }), active: await Coupon.countDocuments({ isArchived: false, isActive: true, startDate: { $lte: now }, endDate: { $gte: now } }), totalRedemptions: usage[0]?.redemptions || 0, totalDiscountGiven: usage[0]?.discount || 0 };
    res.json({ success: true, data, stats, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) { fail(res, error); }
};

exports.details = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Coupon not found." });
    const coupon = await Coupon.findOne({ _id: req.params.id, isArchived: false })
      .populate("productIds", "name primary_image")
      .populate("categoryIds", "name")
      .populate("brandIds", "name")
      .populate("createdBy", "name email")
      .populate("updatedBy", "name email")
      .lean();
    if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found." });
    res.json({ success: true, data: coupon });
  }
  catch (error) { fail(res, error); }
};

exports.update = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Coupon not found." });
    const data = pick(req.body || {});
    const coupon = await Coupon.findOne({ _id: req.params.id, isArchived: false });
    if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found." });
    const merged = pick({ ...coupon.toObject(), ...data });
    validateInput(merged); await validateTargetOwnership(merged);
    if (data.type === "free_shipping" || data.type === "buy_x_get_y") data.value = 0;
    coupon.set({ ...data, updatedBy: req.user._id, configVersion: (Number(coupon.configVersion) || 0) + 1 });
    await coupon.save();
    res.json({ success: true, data: coupon });
  } catch (error) { fail(res, error); }
};

exports.setStatus = async (req, res) => {
  try { if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Coupon not found." }); if (typeof req.body?.isActive !== "boolean") return res.status(400).json({ success: false, message: "Active status must be true or false." }); const coupon = await Coupon.findOneAndUpdate({ _id: req.params.id, isArchived: false }, { $set: { isActive: req.body.isActive, updatedBy: req.user._id }, $inc: { configVersion: 1 } }, { returnDocument: "after" }); if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found." }); res.json({ success: true, data: coupon }); }
  catch (error) { fail(res, error); }
};

exports.archive = async (req, res) => {
  try { if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Coupon not found." }); const coupon = await Coupon.findOneAndUpdate({ _id: req.params.id, isArchived: false }, { $set: { isArchived: true, isActive: false, updatedBy: req.user._id }, $inc: { configVersion: 1 } }, { returnDocument: "after" }); if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found." }); res.json({ success: true, data: coupon }); }
  catch (error) { fail(res, error); }
};

exports.redemptions = async (req, res) => {
  try { if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Coupon not found." }); const usages = await CouponUsage.find({ coupon_id: req.params.id }).populate("user_id", "name email").populate("order_id", "order_number total status").sort({ createdAt: -1 }).limit(200).lean(); res.json({ success: true, data: usages }); }
  catch (error) { fail(res, error); }
};

exports.analytics = async (req, res) => {
  try {
    const rows = await CouponUsage.aggregate([{ $match: { status: "redeemed" } }, { $group: { _id: "$coupon_id", redemptions: { $sum: 1 }, discount: { $sum: "$discount_amount" } } }]);
    res.json({ success: true, data: rows });
  } catch (error) { fail(res, error); }
};

exports.targetOptions = async (req, res) => {
  try {
    const type = String(req.query.type || "");
    const search = String(req.query.search || "").trim();
    const nameFilter = search ? { name: { $regex: escapeRegex(search), $options: "i" } } : {};
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 100));
    let rows = type === "products"
      ? await Product.find({ is_deleted: { $ne: true }, status: { $ne: "inactive" }, ...nameFilter }).select("_id name primary_image").sort({ name: 1 }).limit(limit).lean()
      : type === "categories"
        ? await Category.find({ is_deleted: { $ne: true }, ...nameFilter }).select("_id name").sort({ name: 1 }).limit(limit).lean()
        : type === "brands"
          ? await Brand.find({ is_deleted: { $ne: true }, ...nameFilter }).select("_id name").sort({ name: 1 }).limit(limit).lean()
        : null;
    if (!rows) return res.status(400).json({ success: false, message: "Choose products, categories, or brands." });
    if (type === "products" && rows.length) {
      const variants = await Variant.find({ product_id: { $in: rows.map((product) => product._id) } }).select("product_id selling_price images").sort({ createdAt: 1 }).lean();
      const firstVariant = new Map();
      for (const variant of variants) if (!firstVariant.has(String(variant.product_id))) firstVariant.set(String(variant.product_id), variant);
      rows = rows.map((product) => {
        const variant = firstVariant.get(String(product._id));
        return { ...product, variants: variant ? [variant] : product.primary_image ? [{ selling_price: 0, images: [{ img_url: product.primary_image }] }] : [] };
      });
    }
    res.json({ success: true, data: rows });
  } catch (error) { fail(res, error); }
};

async function resolveCart(req) {
  const raw = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!raw.length || raw.length > 100) throw Object.assign(new Error("Your cart is empty or invalid."), { status: 400 });
  const ids = [...new Set(raw.map((i) => String(i.productId || i.product_id || i.id || "")))];
  if (ids.some((id) => !mongoose.isValidObjectId(id))) throw Object.assign(new Error("One or more cart products are invalid."), { status: 400 });
  const products = await Product.find({ _id: { $in: ids }, is_deleted: { $ne: true } })
    .select("name primary_image category_id brand_id tax")
    .populate("category_id", "name")
    .populate("brand_id", "name")
    .lean();
  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const lines = [];
  for (const item of raw) {
    const product = productMap.get(String(item.productId || item.product_id || item.id));
    if (!product) throw Object.assign(new Error("A product in your cart is no longer available."), { status: 400 });
    let variant = item.variant_id && mongoose.isValidObjectId(item.variant_id) ? await Variant.findOne({ _id: item.variant_id, product_id: product._id }).select("selling_price images").lean() : null;
    if (!variant) variant = await Variant.findOne({ product_id: product._id }).select("selling_price images").lean();
    if (!variant) throw Object.assign(new Error("A product variant in your cart is no longer available."), { status: 400 });
    lines.push({ product, variant, raw: item, price: Number(variant.selling_price) || 0, qty: Math.max(1, Math.floor(Number(item.qty) || 1)) });
  }
  return lines;
}

exports.validate = async (req, res) => {
  try {
    const cartLines = await resolveCart(req);
    const now = new Date();
    const activeDiscounts = await Discount.find({ is_deleted: false, isActive: true, status: "active", startDate: { $lte: now }, endDate: { $gte: now } }).select("type value discountValue applyTo selectedProducts selectedCategories selectedBrands isActive name usageLimit usageCount").lean();
    const pricingLines = [];
    const uniqueDealIds = new Set();
    const uniqueBundleIds = new Set();
    for (const [index, line] of cartLines.entries()) {
      const item = line.raw;
      const pricingLine = { index, qty: line.qty, product: line.product, variant: line.variant, isGift: Boolean(item.isBundleGift), clientUnit: null, clientFree: 0 };
      if (item.dealId) {
        if (!mongoose.isValidObjectId(item.dealId)) throw Object.assign(new Error("A cart deal is invalid. Refresh the cart and try again."), { status: 400 });
        pricingLine.dealDoc = await Deal.findById(item.dealId).select("name type applyTo productIds categoryIds brandIds discountValue buyQuantity getQuantity minQuantity isActive startDate endDate freeShippingMethods usageLimit perUserLimit").lean();
        if (!pricingLine.dealDoc || !pricingLine.dealDoc.isActive) throw Object.assign(new Error("A cart deal is no longer available."), { status: 400 });
        uniqueDealIds.add(String(item.dealId));
      }
      if (item.bundleId && mongoose.isValidObjectId(item.bundleId)) {
        pricingLine.bundleId = String(item.bundleId);
        [pricingLine.bundleDoc, pricingLine.bundleDealDoc] = await Promise.all([
          Bundle.findById(item.bundleId).select("name bundlePrice products isActive").lean(),
          Deal.findOne({ _id: item.bundleId, type: "bundle" }).select("name type isActive startDate endDate bundleRule bundlePrice bundleProducts").lean(),
        ]);
        if (pricingLine.bundleDoc?.isActive === false) pricingLine.bundleDoc = null;
        if (pricingLine.bundleDealDoc && (!pricingLine.bundleDealDoc.isActive || (pricingLine.bundleDealDoc.startDate && pricingLine.bundleDealDoc.startDate > now) || (pricingLine.bundleDealDoc.endDate && pricingLine.bundleDealDoc.endDate < now))) pricingLine.bundleDealDoc = null;
        if (!pricingLine.bundleDoc && !pricingLine.bundleDealDoc) throw Object.assign(new Error("A cart bundle is no longer available."), { status: 400 });
        uniqueBundleIds.add(pricingLine.bundleId);
      }
      pricingLines.push(pricingLine);
    }
    const pricedResult = priceCheckout({ lines: pricingLines, discounts: activeDiscounts, now });
    if (pricedResult.errors.length) throw Object.assign(new Error("A discount or bundle in your cart is no longer valid. Refresh the cart and try again."), { status: 400, code: pricedResult.errors[0].code });
    const lines = pricingLines.map((line) => ({ product: line.product, variant: line.variant, price: pricedResult.priced.get(line.index)?.unit || 0, qty: line.qty }));
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.price * line.qty, 0) * 100) / 100;
    let shippingMethod = ["express", "standard"].includes(req.body?.shipping_method) ? req.body.shipping_method : "standard";
    if (req.body?.shipping_method && !["express", "standard"].includes(req.body.shipping_method)) {
      const ShippingMethod = require("../models/ShippingMethod");
      const found = await ShippingMethod.findOne({ code: String(req.body.shipping_method), is_active: true }).select("code").lean();
      if (found) shippingMethod = found.code;
    }
    const freeShipDeals = uniqueDealIds.size ? await Deal.find({ _id: { $in: Array.from(uniqueDealIds) }, type: "free_shipping", isActive: true }).select("freeShippingMethods").lean() : [];
    const hasFreeShippingDeal = freeShipDeals.some((deal) => !Array.isArray(deal.freeShippingMethods) || deal.freeShippingMethods.length === 0 || deal.freeShippingMethods.includes(shippingMethod));
    const shippingItems = lines.map((line) => ({
      productId: line.product._id,
      brandId: line.product.brand_id?._id || line.product.brand_id,
      categoryId: line.product.category_id?._id || line.product.category_id,
    }));
    const { calculateShipping } = require("./shippingController");
    const shippingQuote = hasFreeShippingDeal ? { fee: 0 } : await calculateShipping({ items: shippingItems, method: shippingMethod, subtotal });
    const shipping = Number(shippingQuote?.fee) || 0;
    const couponResult = await validateCoupon({ storeId: req.store?._id, userId: req.user._id, code: req.body?.code, lines, subtotal, shipping });
    const { coupon, discount } = couponResult;
    const tax = Math.round(lines.reduce((sum, line, index) => sum + line.price * line.qty * ((Number(pricingLines[index].product.tax) || 0) / 100), 0));
    res.json({ success: true, data: {
      coupon: { _id: coupon._id, code: coupon.code, name: coupon.name, type: coupon.type, applyTo: coupon.applyTo },
      discount,
      subtotal,
      eligibleSubtotal: couponResult.eligibleSubtotal,
      eligibleQuantity: couponResult.eligibleQuantity,
      eligibleProducts: couponResult.eligibleProducts,
      excludedProducts: couponResult.excludedProducts,
      requiredAmount: couponResult.requiredAmount,
      remainingAmount: couponResult.remainingAmount,
      requiredQuantity: couponResult.requiredQuantity,
      remainingQuantity: couponResult.remainingQuantity,
      shipping,
      tax,
      total: Math.max(0, subtotal + shipping + tax - discount),
    } });
  } catch (error) { fail(res, error); }
};

exports.available = async (_req, res) => {
  try {
    const now = new Date();
    const data = await Coupon.find({ isArchived: false, isActive: true, visibility: "public", startDate: { $lte: now }, endDate: { $gte: now } })
      .select("code name description type value buyQuantity getQuantity applyTo productIds categoryIds brandIds minOrderAmount maxDiscountAmount startDate endDate usageLimit usageCount perCustomerLimit")
      .populate("productIds", "name primary_image")
      .populate("categoryIds", "name")
      .populate("brandIds", "name")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, data });
  }
  catch (error) { fail(res, error); }
};

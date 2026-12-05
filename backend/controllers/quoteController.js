const { statusCounts, sumCounts, facetCounts } = require("../utils/statusCounts"); // status tabs ke liye ek aggregate (§4.3)
const mongoose = require("mongoose");
const { roundMoney: round } = require("../utils/roundMoney"); // ek hi rounding (invoice jaisa)
const { nextSeq, peekSeq, formatNumber, maxNumericSuffix } = require("../utils/counter"); // atomic per-store numbers
const { randomUUID } = require("crypto");
const Quote = require("../models/Quote");
const QuoteNumberReservation = Quote.NumberReservation;
const { auditEvent, diffFields, diffItems, valueText } = require("../utils/auditHistory");
const { escapeRegex } = require("../utils/escapeRegex");

// Atomic counter — reservations bhi isi se number lete hain (pehle 2 collections scan)
const nextQuoteNumber = async () =>
  formatNumber("QUO-", await nextSeq("quote", {
    seed: async () => Math.max(
      await maxNumericSuffix(Quote, "quote_number", /^(?:QT|QUO)-(?:d{4}-)?d+$/),
      await maxNumericSuffix(QuoteNumberReservation, "quote_number", /^(?:QT|QUO)-(?:d{4}-)?d+$/),
    ),
  }), 4);

exports.reserveQuoteNumber = async (req, res) => {
  try {
    const createdby = req.user?._id || null;
    const suppliedToken = String(req.body?.token || "");
    const validReservation = suppliedToken ? await QuoteNumberReservation.findOne({
      token: suppliedToken,
      createdby,
      consumed_at: null,
      expires_at: { $gt: new Date() },
    }).lean() : null;
    if (validReservation) {
      return res.json({ success: true, data: { quote_number: validReservation.quote_number, reservation_token: validReservation.token } });
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        const reservation = await QuoteNumberReservation.create({
          token: randomUUID(),
          quote_number: await nextQuoteNumber(),
          createdby,
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
        return res.json({ success: true, data: { quote_number: reservation.quote_number, reservation_token: reservation.token } });
      } catch (error) {
        if (error.code !== 11000 || attempt === 9) throw error;
      }
    }
  } catch (error) { (require("../utils/logger").error({ err: error }, "quoteController failed"), res.status(500).json({ success: false, message: "Something went wrong. Please try again." })); }
};

const buildQuote = (body = {}) => {
  const customerName = String(body.customer_name || "").trim();
  const quoteDate = new Date(body.quote_date);
  const expiryDate = new Date(body.expiry_date);
  if (!customerName) throw new Error("Customer or lead name is required");
  if (Number.isNaN(quoteDate.getTime()) || Number.isNaN(expiryDate.getTime())) throw new Error("Enter valid quote and expiry dates");
  if (expiryDate < quoteDate) throw new Error("Expiry date must be on or after the quote date");
  if (!Array.isArray(body.items) || !body.items.length) throw new Error("Add at least one product");

  // round = roundMoney (utils/roundMoney.js) — invoice ke saath ek hi jagah ka rounding
  const items = body.items.map((item) => {
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unit_price);
    const gross = quantity * unitPrice;
    const discountRate = Math.max(0, Math.min(100, Number(item.discount_rate ?? (gross ? (Number(item.discount) || 0) / gross * 100 : 0)) || 0));
    const taxRate = Math.max(0, Math.min(100, Number(item.tax_rate) || 0));
    if (!String(item.name || "").trim() || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error("Check product names, quantities, prices, and discounts");
    }
    const discount = round(gross * discountRate / 100);
    if (discount > gross) throw new Error(`Discount cannot exceed the line total for ${item.name}`);
    const tax = round((gross - discount) * taxRate / 100);
    return {
      product_id: mongoose.isValidObjectId(item.product_id) ? item.product_id : null,
      variant_id: mongoose.isValidObjectId(item.variant_id) ? item.variant_id : null,
      name: String(item.name).trim(), variant_name: String(item.variant_name || "").trim(), sku: String(item.sku || "").trim(),
      quantity, unit_price: unitPrice, discount_rate: discountRate, discount, tax_rate: taxRate, tax,
      total: round(gross - discount + tax),
    };
  });
  const subtotal = round(items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0));
  const itemDiscount = round(items.reduce((sum, item) => sum + item.discount, 0));
  const overallDiscountRate = Math.max(0, Math.min(100, Number(body.overall_discount_rate) || 0));
  const overallDiscount = round(Math.max(0, subtotal - itemDiscount) * overallDiscountRate / 100);
  const discount = round(itemDiscount + overallDiscount);
  const taxRate = Math.max(0, Math.min(100, Number(body.tax_rate) || 0));
  const itemTax = round(items.reduce((sum, item) => sum + item.tax, 0));
  const overallTax = round(Math.max(0, subtotal - discount) * taxRate / 100);
  const tax = round(itemTax + overallTax);
  const total = round(subtotal - discount + tax);

  return {
    customer_type: ["Customer", "Lead", "Other"].includes(body.customer_type) ? body.customer_type : "Other",
    customer_id: mongoose.isValidObjectId(body.customer_id) ? body.customer_id : null,
    lead_id: mongoose.isValidObjectId(body.lead_id) ? body.lead_id : null,
    customer_name: customerName,
    customer_email: String(body.customer_email || "").trim().toLowerCase(),
    customer_phone: String(body.customer_phone || "").trim(),
    customer_address: String(body.customer_address || "").trim(),
    quote_date: quoteDate, expiry_date: expiryDate, items, subtotal,
    overall_discount_rate: overallDiscountRate, overall_discount: overallDiscount,
    tax_rate: taxRate, tax, discount, total,
    terms: String(body.terms || "").trim(),
    notes: String(body.notes || "").trim(),
    pdf_design: body.pdf_design && typeof body.pdf_design === "object" ? body.pdf_design : {},
  };
};

exports.listQuotes = async (req, res) => {
  try {
    const filter = { is_deleted: false };
    const search = String(req.query.search || "").trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { quote_number: regex },
        { customer_name: regex },
        { customer_email: regex },
        { customer_phone: regex },
      ];
    }
    if (req.query.status && req.query.status !== "all") filter.status = req.query.status;
    if (req.query.customerType && req.query.customerType !== "all") filter.customer_type = req.query.customerType;
    if (req.query.dateFrom || req.query.dateTo) {
      filter.quote_date = {};
      if (req.query.dateFrom) filter.quote_date.$gte = new Date(`${req.query.dateFrom}T00:00:00.000Z`);
      if (req.query.dateTo) filter.quote_date.$lte = new Date(`${req.query.dateTo}T23:59:59.999Z`);
    }

    const listFields = "_id quote_number customer_type customer_name customer_email customer_phone quote_date expiry_date total status created_at updated_at translations";
    const locale = String(req.query.locale || "en").toLowerCase();
    const localizeQuote = (quote) => {
      const values = quote.translations?.customer_name;
      const translated = values instanceof Map ? values.get(locale) : values?.[locale];
      return { ...quote, translations: { customer_name: translated ? { [locale]: translated } : {} } };
    };

    // Keep the unpaginated shape for callers outside the Quotes list (hard-capped §4.5).
    if (req.query.page === undefined) {
      const { legacyCap } = require("../utils/legacyListCap");
      const quotes = (await Quote.find(filter)
        .select(listFields)
        .sort({ created_at: -1, _id: -1 })
        .limit(legacyCap(0, 50))
        .lean()).map(localizeQuote);
      return res.json({ success: true, data: quotes });
    }

    const requestedPage = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limitRaw = parseInt(req.query.limit, 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 20;
    const filteredTotal = await Quote.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(filteredTotal / limit));
    const page = Math.min(requestedPage, pages);
    // ✅ 4 countDocuments ki jagah ek $group (§4.3)
    const [quotes, statusMap] = await Promise.all([
      Quote.find(filter)
        .select(listFields)
        .sort({ created_at: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      statusCounts(Quote, { match: { is_deleted: false } }),
    ]);
    const total = sumCounts(statusMap);
    const sent = statusMap.Sent || 0;
    const accepted = statusMap.Accepted || 0;
    const rejected = statusMap.Rejected || 0;
    return res.json({
      success: true,
      data: quotes.map(localizeQuote),
      stats: { total, sent, accepted, rejected },
      pagination: { total: filteredTotal, page, limit, pages, hasNext: page < pages, hasPrev: page > 1 },
    });
  } catch (error) { (require("../utils/logger").error({ err: error }, "quoteController failed"), res.status(500).json({ success: false, message: "Something went wrong. Please try again." })); }
};

exports.getQuote = async (req, res) => {
  try {
    const quote = await Quote.findOne({ _id: req.params.id, is_deleted: false })
      .populate("createdby", "name email")
      .populate("items.product_id", "name translations.name")
      .populate({
        path: "items.variant_id",
        select: "title translations.title product_id",
        populate: { path: "product_id", select: "name translations.name" },
      })
      .lean();
    if (!quote) return res.status(404).json({ success: false, message: "Quote not found" });
    res.json({ success: true, data: quote });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};

exports.createQuote = async (req, res) => {
  try {
    const blocked = await require("../utils/planLimits").assertWithinLimit("quotes");
    if (blocked) return res.status(blocked.status).json({ success: false, code: blocked.code || "PLAN_LIMIT_REACHED", kind: "quotes", message: blocked.message });
    const data = buildQuote(req.body);
    const status = ["Pending", "Draft", "Sent"].includes(req.body.status) ? req.body.status : "Pending";
    const reservationToken = String(req.body.quote_number_reservation || "");
    let reservation = null;
    if (reservationToken) {
      reservation = await QuoteNumberReservation.findOneAndUpdate({
        token: reservationToken,
        createdby: req.user?._id || null,
        consumed_at: null,
        expires_at: { $gt: new Date() },
      }, { $set: { consumed_at: new Date() } }, { returnDocument: "after" });
      if (!reservation) return res.status(409).json({ success: false, message: "Quote number reservation expired. Please refresh the editor." });
    }
    let quote;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        quote = await Quote.create({ ...data, quote_number: reservation?.quote_number || await nextQuoteNumber(), status, createdby: req.user?._id || null, activity: [auditEvent(req, "created", [
          { field: "Quote", before: "—", after: data.customer_name },
          ...diffItems([], data.items, { itemFields: { unit_price: "Unit price", discount_rate: "Discount", tax_rate: "Tax" } }),
          { field: "Total", before: "—", after: String(data.total) },
        ])] });
        break;
      } catch (error) {
        if (reservation || error.code !== 11000 || attempt === 4) {
          if (reservation && error.code !== 11000) await QuoteNumberReservation.updateOne({ _id: reservation._id, consumed_at: { $ne: null } }, { $set: { consumed_at: null } });
          throw error;
        }
      }
    }
    res.status(201).json({ success: true, data: quote });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};

exports.updateQuote = async (req, res) => {
  try {
    const data = buildQuote(req.body);
    const quote = await Quote.findOne({ _id: req.params.id, is_deleted: false });
    if (!quote) return res.status(404).json({ success: false, message: "Quote not found" });

    const currentStatus = String(quote.status || "Pending").trim().toLowerCase();
    if (!["pending", "draft"].includes(currentStatus)) {
      return res.status(409).json({ success: false, message: "Only pending or draft quotes can be edited" });
    }

    const requestedStatus = ["Pending", "Draft", "Sent"].includes(req.body.status)
      ? req.body.status
      : (currentStatus === "draft" ? "Draft" : "Pending");
    const before = quote.toObject();
    const changes = [
      ...diffFields(before, data, [["customer_type", "Customer type"], ["customer_name", "Customer"], ["customer_email", "Customer email"], ["customer_phone", "Customer phone"], ["customer_address", "Address"], ["quote_date", "Quote date"], ["expiry_date", "Expiry date"], ["subtotal", "Subtotal"], ["overall_discount_rate", "Overall discount rate"], ["overall_discount", "Overall discount"], ["discount", "Discount"], ["tax_rate", "Tax rate"], ["tax", "Tax"], ["total", "Total"], ["terms", "Terms & conditions"], ["notes", "Notes"]]),
      ...(valueText(before.pdf_design) !== valueText(data.pdf_design) ? [{ field: "PDF design", before: "Previous settings", after: "Updated settings" }] : []),
      ...diffItems(before.items, data.items, { itemFields: { unit_price: "Unit price", discount_rate: "Discount rate", discount: "Discount", tax_rate: "Tax rate", tax: "Tax" } }),
      ...(before.status !== requestedStatus ? [{ field: "Status", before: before.status || "Pending", after: requestedStatus }] : []),
    ];
    quote.set({ ...data, status: requestedStatus, updatedby: req.user?._id || null });
    if (changes.length) quote.activity.push(auditEvent(req, "updated", changes));
    await quote.save();
    res.json({ success: true, data: quote });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};

exports.updateQuoteStatus = async (req, res) => {
  try {
    if (!["Sent", "Accepted", "Rejected"].includes(req.body.status)) return res.status(400).json({ success: false, message: "Invalid quote status" });
    const quote = await Quote.findOne({ _id: req.params.id, is_deleted: false });
    if (!quote) return res.status(404).json({ success: false, message: "Quote not found" });
    const previousStatus = quote.status;
    if (previousStatus === req.body.status) return res.json({ success: true, data: quote });
    if (req.body.status === "Sent" && !["Pending", "Draft"].includes(previousStatus)) {
      return res.status(409).json({ success: false, message: "Only pending or draft quotes can be marked as sent" });
    }
    quote.status = req.body.status;
    quote.updatedby = req.user?._id || null;
    quote.activity.push(auditEvent(req, "status", [{ field: "Status", before: previousStatus || "Pending", after: req.body.status }]));
    await quote.save();
    res.json({ success: true, data: quote });
  } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};

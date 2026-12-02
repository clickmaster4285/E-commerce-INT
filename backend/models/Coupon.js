const mongoose = require("mongoose");
const tenantScope = require("../utils/tenantScopePlugin");

const couponSchema = new mongoose.Schema({
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", required: true, index: false },
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: "", trim: true, maxlength: 500 },
  type: { type: String, enum: ["percentage", "fixed", "free_shipping", "buy_x_get_y"], required: true },
  value: { type: Number, default: 0, min: 0 },
  maxDiscountAmount: { type: Number, default: null, min: 0 },
  minOrderAmount: { type: Number, default: 0, min: 0 },
  buyQuantity: { type: Number, default: null, min: 1 },
  getQuantity: { type: Number, default: null, min: 1 },
  applyTo: { type: String, enum: ["all", "products", "categories", "brands"], default: "all" },
  productIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
  categoryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Category" }],
  brandIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Brand" }],
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  usageLimit: { type: Number, default: null, min: 1 },
  perCustomerLimit: { type: Number, default: 1, min: 1 },
  visibility: { type: String, enum: ["public", "private"], default: "private" },
  isActive: { type: Boolean, default: false },
  isArchived: { type: Boolean, default: false },
  usageCount: { type: Number, default: 0, min: 0 },
  configVersion: { type: Number, default: 0, min: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
}, { timestamps: true });

couponSchema.plugin(tenantScope);
couponSchema.index({ storeId: 1, code: 1 }, { unique: true });
couponSchema.index({ storeId: 1, isActive: 1, isArchived: 1, startDate: 1, endDate: 1 });
couponSchema.index({ storeId: 1, createdAt: -1 });
module.exports = mongoose.model("Coupon", couponSchema);

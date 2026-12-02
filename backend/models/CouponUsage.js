const mongoose = require("mongoose");
const tenantScope = require("../utils/tenantScopePlugin");

const couponUsageSchema = new mongoose.Schema({
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: "Store", required: true, index: false },
  coupon_id: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", required: true },
  order_id: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true },
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  code: { type: String, required: true, uppercase: true },
  discount_amount: { type: Number, required: true, min: 0 },
  discount_amount_minor: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["redeemed", "reversed"], default: "redeemed", index: true },
  reversedAt: { type: Date, default: null },
  reversalReason: { type: String, default: "" },
}, { timestamps: true });

couponUsageSchema.plugin(tenantScope);
couponUsageSchema.index({ storeId: 1, coupon_id: 1, order_id: 1 }, { unique: true });
couponUsageSchema.index({ storeId: 1, coupon_id: 1, status: 1, createdAt: -1 });
couponUsageSchema.index({ storeId: 1, user_id: 1, coupon_id: 1, status: 1 });
module.exports = mongoose.model("CouponUsage", couponUsageSchema);

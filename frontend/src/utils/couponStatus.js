export function getCouponStatus(coupon, now = Date.now()) {
  if (coupon?.type !== "percentage") return "Legacy";

  const value = Number(coupon.value);
  const startDate = new Date(coupon.startDate).getTime();
  const endDate = new Date(coupon.endDate).getTime();
  if (!Number.isFinite(value) || value <= 0 || value > 100 || !Number.isFinite(startDate) || !Number.isFinite(endDate) || endDate <= startDate) return "Invalid";
  if (endDate < now) return "Expired";
  if (!coupon.isActive) return "Inactive";
  if (startDate > now) return "Scheduled";
  return "Active";
}

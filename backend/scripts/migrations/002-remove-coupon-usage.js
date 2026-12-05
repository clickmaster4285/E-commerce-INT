const COUPON_USAGE_COLLECTION = "couponusages";

exports.up = async ({ dryRun }) => {
  const db = require("mongoose").connection.db;
  const coupons = db.collection("coupons");
  const usageFields = ["usageLimit", "perCustomerLimit", "usageCount"];
  const fieldFilter = { $or: usageFields.map((field) => ({ [field]: { $exists: true } })) };
  const [couponCount, affectedCoupons, usageCollectionExists] = await Promise.all([
    coupons.countDocuments({}),
    coupons.countDocuments(fieldFilter),
    db.listCollections({ name: COUPON_USAGE_COLLECTION }, { nameOnly: true }).hasNext(),
  ]);

  console.log(`  coupons: ${couponCount} total; ${affectedCoupons} contain usage fields`);
  console.log(`  ${COUPON_USAGE_COLLECTION}: ${usageCollectionExists ? "collection exists" : "collection is already absent"}`);
  if (dryRun) return;

  if (affectedCoupons) {
    const unset = Object.fromEntries(usageFields.map((field) => [field, ""]));
    const result = await coupons.updateMany(fieldFilter, { $unset: unset });
    console.log(`  removed usage fields from ${result.modifiedCount} coupon documents`);
  }

  if (usageCollectionExists) {
    await db.dropCollection(COUPON_USAGE_COLLECTION);
    console.log(`  dropped ${COUPON_USAGE_COLLECTION}`);
  }
};

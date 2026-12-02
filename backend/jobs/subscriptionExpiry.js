const cron = require("node-cron");
const Store = require("../models/Store");
const log = require("../utils/logger");
const { runUnscoped } = require("../utils/tenantContext");
const { withLeaderLock } = require("../utils/leaderLock");

let task = null;
let isRunning = false;

async function expireOnce() {
  if (isRunning) return { expired: 0, skipped: true };
  isRunning = true;
  let expired = 0;
  try {
    await withLeaderLock("subscription-expiry", async () => runUnscoped(async () => {
      const rows = await Store.find({ "subscription.status": { $in: ["active", "trial"] }, "subscription.endDate": { $ne: null, $lte: new Date() }, is_deleted: { $ne: true } }).select("_id store_name subscription").limit(250).lean();
      for (const row of rows) {
        const changed = await Store.updateOne({ _id: row._id, "subscription.status": row.subscription.status, "subscription.endDate": { $lte: new Date() } }, { $set: { "subscription.status": "expired" } });
        if (!changed.modifiedCount) continue;
        expired += 1;
        try {
          await require("../utils/superAdminActivity").logActivity({ action: `Subscription expired: ${row.store_name}`, entityType: "store", entityId: String(row._id), details: { storeName: row.store_name, previous: row.subscription.status, next: "expired" } });
        } catch (error) { log.warn({ err: error }, "subscription expiry audit failed"); }
      }
    }));
  } catch (error) { log.error({ err: error }, "subscription expiry job failed"); }
  finally { isRunning = false; }
  return { expired };
}

function start() {
  if (task) return task;
  task = cron.schedule("* * * * *", () => { expireOnce().catch(() => {}); });
  return task;
}
function stop() { if (task) { task.stop(); task = null; } }

module.exports = { start, stop, expireOnce };

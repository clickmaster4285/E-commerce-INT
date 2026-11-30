// Store.create inside withTx → default roles / attributes / tax seed AFTER commit,
// outside the transaction session (pehle "path 'storeId' is matched twice" +
// "Transaction aborted" retry loop aata tha — super admin /stores/new).
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const { withTx, TxAbort, _resetTxSupportCache } = require("../utils/tx");
const { runWithStore, runUnscoped } = require("../utils/tenantContext");

const Store = require("../models/Store");
const Role = require("../models/Role");
const Attribute = require("../models/Attribute");
const TaxClass = require("../models/TaxClass");

let replSet = null;

test.before(async () => {
  try {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
    await mongoose.connect(replSet.getUri(), { serverSelectionTimeoutMS: 10000 });
    _resetTxSupportCache();
    await Promise.all([Store, Role, Attribute, TaxClass].map((m) => m.init()));
  } catch (err) {
    console.warn("MongoMemoryReplSet unavailable:", err.message);
    if (mongoose.connection.readyState === 1) await mongoose.disconnect().catch(() => {});
    if (replSet) await replSet.stop().catch(() => {});
    replSet = null;
  }
});

test.after(async () => {
  _resetTxSupportCache();
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
  if (replSet) await replSet.stop().catch(() => {});
});

async function waitFor(check, ms = 10000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

// async wrapper: Mongoose query lazy hai — context ke andar hi await ho
const scoped = (storeId, fn) => runWithStore(storeId, async () => await fn());

test("store created in withTx gets roles, attributes and tax class after commit", async (t) => {
  if (!replSet) return t.skip("no replica set");
  const { result: store } = await runUnscoped(() =>
    withTx(() => Store.create({ store_name: "Tx Seed", subdomain: "txseed" })),
  );

  const ok = await waitFor(async () => {
    const [roles, attrs, tax] = await scoped(store._id, () => Promise.all([
      Role.countDocuments({ is_system: true }),
      Attribute.countDocuments({}),
      TaxClass.countDocuments({ name: "Standard" }),
    ]));
    return roles === 4 && attrs > 0 && tax === 1;
  });
  assert.ok(ok, "seed data should appear for the new store");

  const roles = await scoped(store._id, () => Role.find({ is_system: true }).lean());
  assert.ok(roles.every((r) => String(r.storeId) === String(store._id)));
});

test("aborted withTx does not seed an orphan store", async (t) => {
  if (!replSet) return t.skip("no replica set");
  let id = null;
  await assert.rejects(runUnscoped(() => withTx(async () => {
    const s = await Store.create({ store_name: "Aborted", subdomain: "txabort" });
    id = s._id;
    throw new TxAbort(400, { message: "nope" });
  })));
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await Store.exists({ _id: id }).setOptions({ skipTenantScope: true }), null);
  assert.equal(await Role.countDocuments({ storeId: id }).setOptions({ skipTenantScope: true }), 0);
});

test("upsert with explicit own storeId in filter works; other store blocked", async (t) => {
  if (!replSet) return t.skip("no replica set");
  const a = new mongoose.Types.ObjectId();
  const b = new mongoose.Types.ObjectId();
  const role = await scoped(a, () => Role.findOneAndUpdate(
    { storeId: a, name: "Custom", is_system: false },
    { $set: { permissions: { pos: true } } },
    { upsert: true, returnDocument: "after" },
  ));
  assert.equal(String(role.storeId), String(a));
  await assert.rejects(
    scoped(a, () => Role.findOneAndUpdate({ storeId: b, name: "X" }, { $set: {} }, { upsert: true })),
    /Cross-store upsert blocked/,
  );
});

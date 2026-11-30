// ==========================================================
// BACKFILL THEME TEMPLATE — har store ke theme par templateId = "default"
// ----------------------------------------------------------
// Store templates (config/storeTemplates.js) se pehle ke themes me
// templateId nahi tha. Validator missing ko "default" maan leta hai, lekin
// pehli save par sirf draft me aata → editor bina wajah "unpublished
// changes" dikhata. Ye script draft + published dono me ek saath set karta
// hai aur dono hashes dobara banata hai (controller ka themeHash jaisa).
//
// Concurrency: update sirf tab jab draftRevision / publishedVersion wahi
// hon jo padhe the (beech me admin ne save kiya → skip, dobara chalao).
//
//   node scripts/backfillThemeTemplate.js          → dry run
//   node scripts/backfillThemeTemplate.js --apply  → DB update
// ==========================================================
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const crypto = require("crypto");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const StoreTheme = require("../models/StoreTheme");
const { DEFAULT_TEMPLATE_ID } = require("../config/storeTemplates");

const APPLY = process.argv.includes("--apply");
const themeHash = (value) => crypto.createHash("sha1").update(JSON.stringify(value || null)).digest("hex");

// templateId pehli key (buildDefaultTheme jaisa) — baqi data bilkul same
const withTemplate = (data) => (data && typeof data === "object" && !data.templateId ? { templateId: DEFAULT_TEMPLATE_ID, ...data } : data);

(async () => {
  await connectDB();
  console.log(APPLY ? "APPLY mode" : "DRY RUN (add --apply to change the DB)");

  // Koi tenant context nahi → plugin filter nahi lagata (jaan boojh kar saare stores)
  const themes = await StoreTheme.find({
    $or: [
      { draft: { $ne: null }, "draft.templateId": { $exists: false } },
      { published: { $ne: null }, "published.templateId": { $exists: false } },
    ],
  })
    .select("storeId draft published draftRevision publishedVersion")
    .setOptions({ skipTenantScope: true })
    .lean();
  console.log(`${themes.length} theme(s) without a template`);

  let updated = 0;
  let skipped = 0;
  for (const doc of themes) {
    const draft = withTemplate(doc.draft);
    const published = withTemplate(doc.published);
    if (!APPLY) {
      console.log(`  store ${doc.storeId} → "${DEFAULT_TEMPLATE_ID}"`);
      continue;
    }
    const res = await StoreTheme.updateOne(
      { _id: doc._id, draftRevision: doc.draftRevision, publishedVersion: doc.publishedVersion },
      { $set: { draft, published, draft_hash: draft ? themeHash(draft) : null, published_hash: published ? themeHash(published) : null } },
    ).setOptions({ skipTenantScope: true });
    if (res.modifiedCount) updated += 1;
    else {
      skipped += 1;
      console.log(`  store ${doc.storeId}: changed while running, skipped (run again)`);
    }
  }
  if (APPLY) console.log(`Done: ${updated} updated, ${skipped} skipped`);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

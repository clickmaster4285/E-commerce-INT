const mongoose = require("mongoose");
const tenantScope = require("../utils/tenantScopePlugin");

const bulkImportErrorSchema = new mongoose.Schema(
  {
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "BulkImportJob", required: true, index: true },
    row: { type: Number, required: true, index: true },
    name: { type: String, default: "" },
    sku: { type: String, default: "" },
    field: { type: String, default: "import" },
    fieldLabel: { type: String, default: "Import" },
    errorType: { type: String, required: true, index: true },
    kind: { type: String, default: "" },
    code: { type: String, default: "" },
    message: { type: String, required: true },
    suggested: { type: String, default: "" },
    status: { type: String, enum: ["failed", "skipped"], required: true },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, versionKey: false }
);

bulkImportErrorSchema.index({ storeId: 1, jobId: 1, row: 1, field: 1 });
bulkImportErrorSchema.plugin(tenantScope);

module.exports = mongoose.model("BulkImportError", bulkImportErrorSchema);

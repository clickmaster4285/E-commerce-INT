const mongoose = require("mongoose");
const tenantScope = require("../utils/tenantScopePlugin");

const STATUSES = ["pending", "processing", "completed", "completed_with_errors", "failed"];
const MODES = ["create_only", "update_only", "create_update"];
const FORMATS = ["csv", "xlsx"];

const bulkImportJobSchema = new mongoose.Schema(
  {
    operationType: { type: String, enum: ["import", "export"], required: true },
    status: { type: String, enum: STATUSES, default: "pending", index: true },
    importMode: { type: String, enum: MODES, default: "create_update" },
    matchField: { type: String, default: "sku" },
    format: { type: String, enum: FORMATS, default: "csv" },

    fileName: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },
    mimeType: { type: String, default: "" },
    originalPath: { type: String, default: "" },
    errorReportPath: { type: String, default: "" },
    exportedPath: { type: String, default: "" },

    mapping: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Inline corrections: { "<rowNumber>": { "<fieldKey>": "<value>" } }. Array
    // path me store hoti hain (Product/Variant par nahi) taake admin import se
    // pehle hi galat cells theek kar sake aur worker wahi values use kare.
    corrections: { type: mongoose.Schema.Types.Mixed, default: {} },
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    columns: { type: [String], default: [] },
    settings: { type: mongoose.Schema.Types.Mixed, default: {} },

    progress: { type: Number, default: 0 },
    totalRows: { type: Number, default: 0 },
    validRows: { type: Number, default: 0 },
    invalidRows: { type: Number, default: 0 },
    newProducts: { type: Number, default: 0 },
    existingProducts: { type: Number, default: 0 },
    duplicateRows: { type: Number, default: 0 },
    totalErrors: { type: Number, default: 0 },
    correctedRows: { type: Number, default: 0 },
    successCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
    rowErrorCount: { type: Number, default: 0 },
    errorSummary: { type: mongoose.Schema.Types.Mixed, default: [] },
    rowErrors: { type: mongoose.Schema.Types.Mixed, default: [] },
    previewRows: { type: mongoose.Schema.Types.Mixed, default: [] },
    message: { type: String, default: "" },

    createdby: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    completedAt: { type: Date, default: null },
    is_deleted: { type: Boolean, default: false },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    versionKey: false,
  }
);

bulkImportJobSchema.index({ storeId: 1, created_at: -1, _id: -1 });
bulkImportJobSchema.index({ storeId: 1, operationType: 1, status: 1 });
bulkImportJobSchema.plugin(tenantScope);

module.exports = mongoose.model("BulkImportJob", bulkImportJobSchema);

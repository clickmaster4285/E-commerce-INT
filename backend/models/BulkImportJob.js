const mongoose = require("mongoose");
const tenantScope = require("../utils/tenantScopePlugin");

const STATUSES = ["draft", "pending", "processing", "completed", "completed_with_errors", "failed"];
const FORMATS = ["csv", "xlsx"];

const bulkImportJobSchema = new mongoose.Schema(
  {
    operationType: { type: String, enum: ["import", "export"], required: true },
    status: { type: String, enum: STATUSES, default: "draft", index: true },
    format: { type: String, enum: FORMATS, default: "csv" },
    fileName: { type: String, default: "" },

    // Import-only: parsed header mapping and inline cell corrections.
    mapping: { type: mongoose.Schema.Types.Mixed, default: {} },
    corrections: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Export-only: filters/columns are needed while the worker builds the file.
    filters: { type: mongoose.Schema.Types.Mixed, default: {} },
    columns: { type: [String], default: [] },

    progress: { type: Number, default: 0 },
    // Set only when a confirmed job is queued. Used by startup recovery to tell
    // real queued work apart from abandoned preview drafts.
    queuedAt: { type: Date, default: null },

    totalRows: { type: Number, default: 0 },
    validRows: { type: Number, default: 0 },
    invalidRows: { type: Number, default: 0 },

    successCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },

    // Compact error history. rowErrors is capped; the downloadable report file
    // contains every error. rowErrorCount is the uncapped total.
    rowErrorCount: { type: Number, default: 0 },
    errorSummary: { type: mongoose.Schema.Types.Mixed, default: [] },
    rowErrors: { type: mongoose.Schema.Types.Mixed, default: [] },
    message: { type: String, default: "" },

    completedAt: { type: Date, default: null },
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

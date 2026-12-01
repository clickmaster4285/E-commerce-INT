const fs = require("fs");
const path = require("path");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const BulkImportJob = require("../models/BulkImportJob");
const { add } = require("../jobs/queue");
const {
  FIELD_DEFINITIONS,
  EXPORT_COLUMNS,
  MAX_ROWS,
  analyzeColumnMapping,
  analyzeMapping,
  missingRequiredFields,
  parseUploadedFile,
  validateRows,
  storeUploadedFile,
  writeErrorReport,
  csvCell,
  buildTemplate,
} = require("../services/bulkImportService");
const { uploadDirFor } = require("../utils/uploadPaths");

const safeNumber = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
};

const parseJsonParam = (value, fallback) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

// Naya workflow mapping frontend se nahi aati: headers khud detect hoti hain.
// Purane clients ke liye explicit mapping accept rehti hai, lekin us par bhi
// unmatched / duplicate / missing-required warnings wahi rehti hain.
const resolveMappingAnalysis = (headers, rawMapping) => {
  const requested = rawMapping && typeof rawMapping === "object" && !Array.isArray(rawMapping) ? rawMapping : null;
  return requested ? analyzeMapping(headers, requested) : analyzeColumnMapping(headers);
};

const mappingAnalysisPayload = (analysis) => ({
  mapping: analysis.mapping,
  unmatchedColumns: analysis.unmatchedColumns,
  duplicateColumns: analysis.duplicateColumns,
  missingRequiredFields: analysis.missingRequiredFields,
});

const assertRequiredColumns = (mapping) => {
  const missing = missingRequiredFields(mapping);
  if (!missing.length) return;
  throw new AppError(
    `Required columns could not be detected: ${missing.map((field) => field.label).join(", ")}.`,
    { status: 400, code: "MISSING_REQUIRED_COLUMNS", details: { missingRequiredFields: missing } }
  );
};

const jobDto = (job) => ({
  id: String(job._id),
  operationType: job.operationType,
  status: job.status,
  importMode: job.importMode,
  matchField: job.matchField,
  format: job.format,
  fileName: job.fileName,
  fileSize: job.fileSize,
  mimeType: job.mimeType,
  progress: job.progress,
  totalRows: job.totalRows,
  validRows: job.validRows,
  invalidRows: job.invalidRows,
  newProducts: job.newProducts,
  existingProducts: job.existingProducts,
  duplicateRows: job.duplicateRows,
  successCount: job.successCount,
  updatedCount: job.updatedCount,
  failedCount: job.failedCount,
  skippedCount: job.skippedCount,
  message: job.message,
  rowErrors: job.rowErrors || [],
  previewRows: job.previewRows || [],
  createdBy: job.createdby || null,
  created_at: job.created_at,
  completedAt: job.completedAt,
  hasOriginal: Boolean(job.originalPath),
  hasErrorReport: Boolean(job.errorReportPath),
  hasExport: Boolean(job.exportedPath),
});

const resolveJobFilePath = (job, kind) => {
  const field = kind === "original" ? "originalPath" : kind === "export" ? "exportedPath" : "errorReportPath";
  const target = job[field];
  if (!target) throw new AppError("File is not available for this job.", { status: 404, code: "NOT_FOUND" });
  const allowedDir = path.resolve(uploadDirFor({ store: { _id: job.storeId } }, "bulk-products", String(job._id)));
  const resolved = path.resolve(target);
  if (resolved !== allowedDir && !resolved.startsWith(`${allowedDir}${path.sep}`)) {
    throw new AppError("File is not available for this job.", { status: 404, code: "NOT_FOUND" });
  }
  if (!fs.existsSync(resolved)) throw new AppError("File is not available for this job.", { status: 404, code: "NOT_FOUND" });
  return resolved;
};

const getTemplate = asyncHandler(async (req, res) => {
  const format = req.query.format === "xlsx" ? "xlsx" : "csv";
  const buffer = buildTemplate(format);
  res.setHeader("Content-Type", format === "xlsx"
    ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    : "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="product-import-template.${format}"`);
  return res.status(200).send(buffer);
});

const createImportJob = asyncHandler(async (req, res) => {
  if (!req.file?.buffer) throw new AppError("Please upload a CSV or XLSX file.", { status: 400, code: "FILE_REQUIRED" });

  const parsed = parseUploadedFile(req.file.buffer, req.file.originalname);
  if (!parsed.rows.length) throw new AppError("The uploaded file has no data rows.", { status: 400, code: "EMPTY_FILE" });
  if (parsed.rows.length > MAX_ROWS) {
    throw new AppError(`A file can contain at most ${MAX_ROWS} rows.`, { status: 400, code: "TOO_MANY_ROWS" });
  }

  const analysis = resolveMappingAnalysis(parsed.headers, parseJsonParam(req.body.mapping, null));
  const mapping = analysis.mapping;
  const importMode = ["create_only", "update_only", "create_update"].includes(req.body.importMode)
    ? req.body.importMode
    : "create_update";
  const validation = await validateRows({ rows: parsed.rows, mapping, importMode });

  const job = await BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode,
    matchField: req.body.matchField === "sku" ? "sku" : "sku",
    format: String(req.file.originalname).toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv",
    fileName: req.file.originalname,
    fileSize: req.file.size,
    mimeType: req.file.mimetype,
    mapping,
    totalRows: validation.summary.totalRows,
    validRows: validation.summary.validRows,
    invalidRows: validation.summary.invalidRows,
    newProducts: validation.summary.newProducts,
    existingProducts: validation.summary.productsToUpdate,
    duplicateRows: validation.summary.duplicateRows,
    rowErrors: validation.rowErrors,
    previewRows: validation.rows.slice(0, 50).map((item) => ({
      row: item.row,
      values: item.record,
      existing: item.existing,
      action: item.action,
      rowErrors: item.rowErrors,
    })),
    createdby: req.user?._id || null,
  });
  storeUploadedFile(job, req.file.buffer);
  await job.save();

  return res.status(201).json({
    jobId: String(job._id),
    headers: parsed.headers,
    ...mappingAnalysisPayload(analysis),
    fieldDefinitions: FIELD_DEFINITIONS,
    summary: validation.summary,
    rows: job.previewRows,
    rowErrors: validation.rowErrors,
    truncated: parsed.truncated,
    job: jobDto(job),
  });
});

const confirmImport = asyncHandler(async (req, res) => {
  const job = await BulkImportJob.findById(req.body.jobId);
  if (!job || job.operationType !== "import") {
    throw new AppError("Import job not found.", { status: 404, code: "NOT_FOUND" });
  }
  if (["processing", "completed", "completed_with_errors"].includes(job.status)) {
    throw new AppError("This import job has already been processed.", { status: 409, code: "JOB_ALREADY_PROCESSED" });
  }
  if (req.body.mapping) job.mapping = parseJsonParam(req.body.mapping, job.mapping);
  if (["create_only", "update_only", "create_update"].includes(req.body.importMode)) job.importMode = req.body.importMode;
  assertRequiredColumns(job.mapping);
  await job.save();

  await add("bulkImport", { jobId: String(job._id) }, { jobId: `bulk-import-${job._id}`, attempts: 1 });
  return res.status(202).json({ jobId: String(job._id), status: "pending" });
});

const startImport = asyncHandler(async (req, res) => {
  const preview = await createImportJobHandler(req, res, true);
  return preview;
});

const createImportJobHandler = asyncHandler(async (req, res, internal = false) => {
  if (!req.file?.buffer) throw new AppError("Please upload a CSV or XLSX file.", { status: 400, code: "FILE_REQUIRED" });
  const parsed = parseUploadedFile(req.file.buffer, req.file.originalname);
  if (!parsed.rows.length) throw new AppError("The uploaded file has no data rows.", { status: 400, code: "EMPTY_FILE" });
  if (parsed.rows.length > MAX_ROWS) {
    throw new AppError(`A file can contain at most ${MAX_ROWS} rows.`, { status: 400, code: "TOO_MANY_ROWS" });
  }
  const analysis = resolveMappingAnalysis(parsed.headers, parseJsonParam(req.body.mapping, null));
  const mapping = analysis.mapping;
  assertRequiredColumns(mapping);
  const importMode = ["create_only", "update_only", "create_update"].includes(req.body.importMode)
    ? req.body.importMode
    : "create_update";
  const validation = await validateRows({ rows: parsed.rows, mapping, importMode });
  const job = await BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode,
    matchField: "sku",
    format: String(req.file.originalname).toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv",
    fileName: req.file.originalname,
    fileSize: req.file.size,
    mimeType: req.file.mimetype,
    mapping,
    totalRows: validation.summary.totalRows,
    validRows: validation.summary.validRows,
    invalidRows: validation.summary.invalidRows,
    newProducts: validation.summary.newProducts,
    existingProducts: validation.summary.productsToUpdate,
    duplicateRows: validation.summary.duplicateRows,
    rowErrors: validation.rowErrors,
    previewRows: validation.rows.slice(0, 50).map((item) => ({
      row: item.row,
      values: item.record,
      existing: item.existing,
      action: item.action,
      rowErrors: item.rowErrors,
    })),
    createdby: req.user?._id || null,
  });
  storeUploadedFile(job, req.file.buffer);
  await job.save();
  await add("bulkImport", { jobId: String(job._id) }, { jobId: `bulk-import-${job._id}`, attempts: 1 });
  return res.status(202).json({ jobId: String(job._id), status: "pending", job: jobDto(job) });
});

const exportProducts = asyncHandler(async (req, res) => {
  const source = req.method === "GET" ? req.query : req.body;
  const filters = parseJsonParam(source.filters, {}) || {};
  const requestedColumns = parseJsonParam(source.columns, []) || [];
  const columns = requestedColumns.filter((column) => EXPORT_COLUMNS.some((item) => item.key === column));
  const format = source.format === "xlsx" ? "xlsx" : "csv";

  const job = await BulkImportJob.create({
    operationType: "export",
    status: "pending",
    format,
    fileName: `products-export.${format}`,
    filters,
    columns: columns.length ? columns : EXPORT_COLUMNS.map((item) => item.key),
    createdby: req.user?._id || null,
  });
  await add("bulkExport", { jobId: String(job._id) }, { jobId: `bulk-export-${job._id}`, attempts: 1 });
  return res.status(202).json({ jobId: String(job._id), status: "pending" });
});

const getJob = asyncHandler(async (req, res) => {
  const job = await BulkImportJob.findById(req.params.id);
  if (!job) throw new AppError("Job not found.", { status: 404, code: "NOT_FOUND" });
  return res.status(200).json({ job: jobDto(job) });
});

const history = asyncHandler(async (req, res) => {
  const page = Math.max(1, safeNumber(req.query.page, 1));
  const limit = Math.min(50, Math.max(1, safeNumber(req.query.limit, 20)));
  const query = {};
  if (["import", "export"].includes(req.query.operationType)) query.operationType = req.query.operationType;
  if (req.query.status) query.status = req.query.status;
  if (req.query.search) query.fileName = { $regex: String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };

  const [items, total] = await Promise.all([
    BulkImportJob.find(query).sort({ created_at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    BulkImportJob.countDocuments(query),
  ]);
  return res.status(200).json({
    items: items.map((job) => jobDto(job)),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
});

const historyDetail = asyncHandler(async (req, res) => {
  const job = await BulkImportJob.findById(req.params.id);
  if (!job) throw new AppError("Job not found.", { status: 404, code: "NOT_FOUND" });
  return res.status(200).json({ job: jobDto(job) });
});

const downloadErrorReport = asyncHandler(async (req, res) => {
  const job = await BulkImportJob.findById(req.params.id);
  if (!job) throw new AppError("Job not found.", { status: 404, code: "NOT_FOUND" });
  let target;
  if (job.errorReportPath && fs.existsSync(job.errorReportPath)) {
    target = resolveJobFilePath(job, "rowErrors");
  } else {
    const rows = [["Row", "Field", "Message"]];
    (job.rowErrors || []).forEach((error) => rows.push([error.row, error.field, error.message]));
    const dir = path.resolve(uploadDirFor({ store: { _id: job.storeId } }, "bulk-products", String(job._id)));
    fs.mkdirSync(dir, { recursive: true });
    target = path.join(dir, `rowErrors-${job._id}.csv`);
    fs.writeFileSync(target, `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`, "utf8");
    job.errorReportPath = target;
    await job.save();
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="import-rowErrors-${job._id}.csv"`);
  return res.status(200).send(fs.readFileSync(target));
});

const downloadJobFile = asyncHandler(async (req, res) => {
  const job = await BulkImportJob.findById(req.params.id);
  if (!job) throw new AppError("Job not found.", { status: 404, code: "NOT_FOUND" });
  const kind = ["original", "error", "export"].includes(req.query.kind) ? req.query.kind : "export";
  const target = resolveJobFilePath(job, kind);
  const extension = path.extname(target) || (kind === "export" && job.format === "xlsx" ? ".xlsx" : ".csv");
  res.setHeader("Content-Type", extension === ".xlsx"
    ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    : "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${kind}-${job._id}${extension}"`);
  return res.status(200).send(fs.readFileSync(target));
});

module.exports = {
  getTemplate,
  preview: createImportJob,
  confirmImport,
  startImport,
  exportProducts,
  getJob,
  history,
  historyDetail,
  downloadErrorReport,
  downloadJobFile,
};

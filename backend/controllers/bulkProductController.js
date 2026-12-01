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
  parseJobFile,
  validateRows,
  mergeCorrections,
  storeUploadedFile,
  buildErrorReportRows,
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

// Missing required column, empty cell aur invalid value ko alag dikhana zaroori
// hai. missingColumns sirf woh columns batata hai jo file me hain hi nahi; baqi
// farq row-level `kind` (empty/invalid/duplicate/conflict) se aata hai.
const buildValidationMeta = (validation, mapping = {}) => {
  const rows = validation?.rows || [];
  const missingColumns = missingRequiredFields(mapping)
    .map((field) => ({
      ...field,
      affectedRows: rows.filter((item) => item.rowErrors.some((error) => error.field === field.key)).length,
      canFixInline: true,
      autoCreate: false,
    }))
    .filter((field) => field.affectedRows > 0);
  const summary = validation?.summary || {};
  return {
    missingColumns,
    autoCreateSummary: {
      categories: summary.autoCreateCategories || 0,
      brands: summary.autoCreateBrands || 0,
      categoryRows: summary.autoCreateCategoryRows || 0,
      brandRows: summary.autoCreateBrandRows || 0,
      categoryNames: (summary.autoCreateCategoryNames || []).slice(0, 50),
      brandNames: (summary.autoCreateBrandNames || []).slice(0, 50),
    },
  };
};

const assertRequiredColumns = (mapping) => {
  const missing = missingRequiredFields(mapping);
  if (!missing.length) return;
  throw new AppError(
    `Required columns could not be detected: ${missing.map((field) => field.label).join(", ")}.`,
    { status: 400, code: "MISSING_REQUIRED_COLUMNS", details: { missingRequiredFields: missing } }
  );
};

const rowPreviewDto = (item) => ({
  row: item.row,
  values: item.record,
  rawValues: item.rawValues || {},
  existing: item.existing,
  action: item.action,
  autoCreate: item.autoCreate || {},
  rowErrors: item.rowErrors,
  corrected: Boolean(item.corrected),
  correctedFields: item.correctedFields || [],
});

const applyValidationToJob = (job, validation) => {
  job.totalRows = validation.summary.totalRows;
  job.validRows = validation.summary.validRows;
  job.invalidRows = validation.summary.invalidRows;
  job.newProducts = validation.summary.newProducts;
  job.existingProducts = validation.summary.productsToUpdate;
  job.duplicateRows = validation.summary.duplicateRows;
  job.totalErrors = validation.summary.totalErrors;
  job.correctedRows = validation.summary.correctedRows;
  job.rowErrors = validation.rowErrors;
  job.previewRows = validation.rows.slice(0, 50).map(rowPreviewDto);
};

const findImportJob = async (id) => {
  const job = await BulkImportJob.findById(id);
  if (!job || job.operationType !== "import") {
    throw new AppError("Import job not found.", { status: 404, code: "NOT_FOUND" });
  }
  return job;
};

const parseJobSource = (job) => {
  try {
    return parseJobFile(job);
  } catch {
    throw new AppError("The source file for this job is no longer available.", { status: 409, code: "SOURCE_FILE_MISSING" });
  }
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
  totalErrors: job.totalErrors || 0,
  correctedRows: job.correctedRows || 0,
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
  const meta = buildValidationMeta(validation, mapping);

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
    totalErrors: validation.summary.totalErrors,
    correctedRows: validation.summary.correctedRows,
    rowErrors: validation.rowErrors,
    previewRows: validation.rows.slice(0, 50).map(rowPreviewDto),
    createdby: req.user?._id || null,
  });
  storeUploadedFile(job, req.file.buffer);
  await job.save();

  return res.status(201).json({
    jobId: String(job._id),
    headers: parsed.headers,
    ...mappingAnalysisPayload(analysis),
    ...meta,
    fieldDefinitions: FIELD_DEFINITIONS,
    summary: validation.summary,
    rows: job.previewRows,
    rowErrors: validation.rowErrors,
    truncated: parsed.truncated,
    job: jobDto(job),
  });
});

const confirmImport = asyncHandler(async (req, res) => {
  const job = await findImportJob(req.body.jobId);
  if (["processing", "completed", "completed_with_errors"].includes(job.status)) {
    throw new AppError("This import job has already been processed.", { status: 409, code: "JOB_ALREADY_PROCESSED" });
  }
  if (req.body.mapping) job.mapping = parseJsonParam(req.body.mapping, job.mapping);
  if (["create_only", "update_only", "create_update"].includes(req.body.importMode)) job.importMode = req.body.importMode;

  // Source file par independent revalidation (inline corrections ke saath).
  // Missing mapped column ab block nahi karta agar corrections us field ko
  // bhar rahi hon; sirf zero valid rows par import rokta hai.
  const parsed = parseJobSource(job);
  const validation = await validateRows({
    rows: parsed.rows,
    mapping: job.mapping,
    importMode: job.importMode,
    corrections: job.corrections,
  });
  if (validation.summary.validRows === 0) {
    throw new AppError("There are no valid rows to import. Fix the validation errors and try again.", {
      status: 400,
      code: "NO_VALID_ROWS",
      details: { summary: validation.summary },
    });
  }
  applyValidationToJob(job, validation);
  await job.save();

  await add("bulkImport", { jobId: String(job._id) }, { jobId: `bulk-import-${job._id}`, attempts: 1 });
  return res.status(202).json({
    jobId: String(job._id),
    status: "pending",
    summary: validation.summary,
    ...buildValidationMeta(validation, job.mapping),
  });
});

// Inline corrections save + revalidate. Yeh kabhi product/variant create nahi
// karta; sirf job ke temp record par corrections merge karke summary refresh
// karta hai taake admin ko turant naya valid/error count mile.
const saveCorrections = asyncHandler(async (req, res) => {
  const job = await findImportJob(req.params.id);
  if (["processing", "completed", "completed_with_errors"].includes(job.status)) {
    throw new AppError("This import job has already been processed.", { status: 409, code: "JOB_ALREADY_PROCESSED" });
  }
  const incoming = parseJsonParam(req.body.corrections, {});
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    throw new AppError("Invalid corrections payload.", { status: 400, code: "INVALID_CORRECTIONS" });
  }

  job.corrections = mergeCorrections(job.corrections, incoming);
  const parsed = parseJobSource(job);
  const validation = await validateRows({
    rows: parsed.rows,
    mapping: job.mapping,
    importMode: job.importMode,
    corrections: job.corrections,
  });
  applyValidationToJob(job, validation);
  await job.save();

  return res.status(200).json({
    job: jobDto(job),
    summary: validation.summary,
    mapping: job.mapping,
    fieldDefinitions: FIELD_DEFINITIONS,
    ...buildValidationMeta(validation, job.mapping),
  });
});

// Paginated revalidated rows (filter/search server-side). Har call source file
// dobara padh ke current corrections ke saath validate karta hai.
const getJobRows = asyncHandler(async (req, res) => {
  const job = await findImportJob(req.params.id);
  const parsed = parseJobSource(job);
  const validation = await validateRows({
    rows: parsed.rows,
    mapping: job.mapping,
    importMode: job.importMode,
    corrections: job.corrections,
  });

  const filter = ["all", "errors", "valid", "corrected"].includes(String(req.query.filter))
    ? String(req.query.filter)
    : "all";
  const search = String(req.query.search || "").trim().toLowerCase();
  let items = validation.rows;
  if (filter === "errors") items = items.filter((item) => item.rowErrors.length > 0);
  else if (filter === "valid") items = items.filter((item) => item.rowErrors.length === 0);
  else if (filter === "corrected") items = items.filter((item) => item.corrected);
  if (search) {
    items = items.filter((item) => {
      const name = String(item.record?.name || "").toLowerCase();
      const sku = String(item.record?.sku || "").toLowerCase();
      const category = String(item.record?.category || "").toLowerCase();
      const brand = String(item.record?.brand || "").toLowerCase();
      return name.includes(search) || sku.includes(search) || category.includes(search) || brand.includes(search) || String(item.row) === search;
    });
  }

  const sort = ["row", "status"].includes(String(req.query.sort)) ? String(req.query.sort) : "row";
  const direction = String(req.query.order) === "desc" ? -1 : 1;
  const statusRank = (item) => (item.rowErrors.length ? 0 : item.corrected ? 1 : 2);
  items = [...items].sort((a, b) => {
    if (sort === "status") {
      const diff = statusRank(a) - statusRank(b);
      if (diff !== 0) return diff * direction;
    }
    return (a.row - b.row) * direction;
  });

  const page = Math.max(1, safeNumber(req.query.page, 1));
  const limit = Math.min(200, Math.max(1, safeNumber(req.query.limit, 50)));
  const total = items.length;
  return res.status(200).json({
    items: items.slice((page - 1) * limit, (page - 1) * limit + limit).map(rowPreviewDto),
    summary: validation.summary,
    mapping: job.mapping,
    fieldDefinitions: FIELD_DEFINITIONS,
    headers: parsed.headers,
    ...buildValidationMeta(validation, job.mapping),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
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
  const meta = buildValidationMeta(validation, mapping);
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
    totalErrors: validation.summary.totalErrors,
    correctedRows: validation.summary.correctedRows,
    rowErrors: validation.rowErrors,
    previewRows: validation.rows.slice(0, 50).map(rowPreviewDto),
    createdby: req.user?._id || null,
  });
  storeUploadedFile(job, req.file.buffer);
  await job.save();
  await add("bulkImport", { jobId: String(job._id) }, { jobId: `bulk-import-${job._id}`, attempts: 1 });
  return res.status(202).json({
    jobId: String(job._id),
    status: "pending",
    job: jobDto(job),
    summary: validation.summary,
    ...meta,
  });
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
  // Report ko current corrections ke saath dobara validate karke banao taake
  // row, product name, SKU, field, error aur suggested correction sab aayein.
  let matrix;
  try {
    const parsed = parseJobFile(job);
    const validation = await validateRows({
      rows: parsed.rows,
      mapping: job.mapping,
      importMode: job.importMode,
      corrections: job.corrections,
    });
    const rowErrors = job.rowErrors?.length ? job.rowErrors : validation.rowErrors;
    matrix = buildErrorReportRows({ rows: validation.rows, rowErrors });
  } catch {
    matrix = buildErrorReportRows({ rowErrors: job.rowErrors || [] });
  }
  const dir = path.resolve(uploadDirFor({ store: { _id: job.storeId } }, "bulk-products", String(job._id)));
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `rowErrors-${job._id}.csv`);
  fs.writeFileSync(target, `\uFEFF${matrix.map((row) => row.map(csvCell).join(",")).join("\r\n")}`, "utf8");
  job.errorReportPath = target;
  await job.save();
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
  saveCorrections,
  getJobRows,
  exportProducts,
  getJob,
  history,
  historyDetail,
  downloadErrorReport,
  downloadJobFile,
};

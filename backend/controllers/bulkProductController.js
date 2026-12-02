const fs = require("fs");
const path = require("path");
const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const BulkImportJob = require("../models/BulkImportJob");
const BulkImportError = require("../models/BulkImportError");
const Product = require("../models/Product");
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
  fieldLabelFor,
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
// Preview me aggregated field-wise error counts chahiye taake UI ek chhoti
// summary dikha sake ("Price: 2, Stock: 1") bina saari rows client par bheje.
const buildPreviewErrorSummary = (rows = []) => {
  const byField = new Map();
  rows.forEach((item) => {
    (item.rowErrors || []).forEach((error) => {
      const field = error.field || "other";
      const entry = byField.get(field) || {
        field,
        label: error.fieldLabel || fieldLabelFor(field),
        count: 0,
      };
      entry.count += 1;
      byField.set(field, entry);
    });
  });
  return [...byField.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
};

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
    errorSummary: buildPreviewErrorSummary(rows),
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

const jobDto = (job, { includeRowErrors = false } = {}) => ({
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
  rowErrorCount: job.rowErrorCount || (job.rowErrors || []).length,
  errorSummary: job.errorSummary || [],
  message: job.message,
  rowErrors: includeRowErrors ? job.rowErrors || [] : [],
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
  const importMode = "create_update";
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
  job.importMode = "create_update";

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
    importMode: "create_update",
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

const BULK_ERROR_TYPES = new Set([
  "missing_sku", "duplicate_sku", "invalid_price", "missing_product_name",
  "invalid_category", "invalid_brand", "invalid_stock", "variant_errors",
  "database_validation", "other_errors",
]);

const legacyErrorType = (error) => {
  const field = String(error.field || "").toLowerCase();
  const kind = String(error.kind || "").toLowerCase();
  if (field === "sku" && kind === "duplicate") return "duplicate_sku";
  if (field === "sku" && ["empty", "missing_column"].includes(kind)) return "missing_sku";
  if (field === "name" && ["empty", "missing_column"].includes(kind)) return "missing_product_name";
  if (["selling_price", "cost_price", "compare_at_price"].includes(field)) return "invalid_price";
  if (field === "category") return "invalid_category";
  if (field === "brand") return "invalid_brand";
  if (["quantity", "stock"].includes(field)) return "invalid_stock";
  return "other_errors";
};

const buildLegacyJobErrors = (job) => {
  let legacy = (job.rowErrors || []).map((error, index) => ({
    ...error,
    _id: `legacy-${error.row || 0}-${index}`,
    fieldLabel: error.fieldLabel || fieldLabelFor(error.field),
    errorType: legacyErrorType(error),
    status: error.status || (error.kind === "import" ? "failed" : "skipped"),
  }));
  const isGenericFullFailure = job.failedCount === job.totalRows
    && job.skippedCount === 0
    && legacy.length > 0
    && legacy.every((error) => error.kind === "import" && error.message === "This row could not be saved.");
  if (!isGenericFullFailure) return legacy;

  try {
    const parsed = parseJobFile(job);
    const sourceHeaderFor = (field) => Object.keys(job.mapping || {}).find((header) => job.mapping[header] === field);
    const statusHeader = sourceHeaderFor("status");
    const nameHeader = sourceHeaderFor("name");
    const skuHeader = sourceHeaderFor("sku");
    const enumValues = Product.schema.path("status")?.enumValues || ["active", "inactive"];
    if (!statusHeader) return legacy;

    const allowed = enumValues.map((value) => value.charAt(0).toUpperCase() + value.slice(1)).join(" or ");
    const legacyByRow = new Map(legacy.map((error) => [error.row, error]));
    legacy = parsed.rows.map((sourceRow, index) => {
      const rawStatus = String(sourceRow[statusHeader] ?? "");
      const value = rawStatus.trim() || "(blank)";
      const row = index + 2;
      if (!rawStatus || enumValues.includes(rawStatus)) return legacyByRow.get(row) || null;
      return {
        _id: `legacy-status-${row}`,
        row,
        name: sourceRow[nameHeader] || "",
        sku: sourceRow[skuHeader] || "",
        field: "status",
        fieldLabel: "Status",
        errorType: "database_validation",
        kind: "enum",
        code: "enum",
        message: `Status “${value}” is not supported. Choose ${allowed}.`,
        suggested: `Use ${allowed}.`,
        status: "failed",
      };
    }).filter(Boolean);
  } catch {
    // Fall back to the error details this older job already saved.
  }
  return legacy;
};

const getJobErrors = asyncHandler(async (req, res) => {
  const job = await findImportJob(req.params.id);
  const page = Math.max(1, Math.floor(safeNumber(req.query.page, 1)));
  const allowedLimits = [20, 50, 100];
  const requestedLimit = safeNumber(req.query.limit, 20);
  const limit = allowedLimits.includes(requestedLimit) ? requestedLimit : 20;
  const search = String(req.query.search || "").trim();
  const type = BULK_ERROR_TYPES.has(String(req.query.type || "")) ? String(req.query.type) : "";
  const filterStages = [];
  if (type) filterStages.push({ $match: { errorType: type } });
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filterStages.push({ $match: { $or: [{ name: regex }, { sku: regex }] } });
  }

  const [result = {}] = await BulkImportError.aggregate([
    { $match: { jobId: job._id } },
    {
      $facet: {
        items: [
          ...filterStages,
          { $sort: { row: 1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { _id: 1, row: 1, name: 1, sku: 1, field: 1, fieldLabel: 1, errorType: 1, kind: 1, code: 1, message: 1, suggested: 1, status: 1 } },
        ],
        pagination: [...filterStages, { $count: "total" }],
        summary: [
          { $group: { _id: "$errorType", count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
        ],
      },
    },
  ]);
  let items = result.items || [];
  let errorSummary = (result.summary || []).map((item) => ({ type: item._id, count: item.count }));
  let total = result.pagination?.[0]?.total || 0;
  if (!result.summary?.length && job.rowErrors?.length) {
    const legacy = buildLegacyJobErrors(job);
    const searchPattern = search ? new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
    const filtered = legacy.filter((error) => (!type || error.errorType === type)
      && (!searchPattern || searchPattern.test(String(error.name || "")) || searchPattern.test(String(error.sku || ""))));
    const summary = new Map();
    legacy.forEach((error) => summary.set(error.errorType, (summary.get(error.errorType) || 0) + 1));
    errorSummary = [...summary].map(([summaryType, count]) => ({ type: summaryType, count }));
    total = filtered.length;
    items = filtered.slice((page - 1) * limit, (page - 1) * limit + limit);
  }
  return res.status(200).json({
    items,
    errorSummary,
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
  const importMode = "create_update";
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
  return res.status(200).json({ job: jobDto(job, { includeRowErrors: true }) });
});

const downloadErrorReport = asyncHandler(async (req, res) => {
  const job = await BulkImportJob.findById(req.params.id);
  if (!job) throw new AppError("Job not found.", { status: 404, code: "NOT_FOUND" });
  // Report ko current corrections ke saath dobara validate karke banao taake
  // row, product name, SKU, field, error aur suggested correction sab aayein.
  let matrix;
  try {
    const persistedErrors = await BulkImportError.find({ jobId: job._id }).sort({ row: 1, _id: 1 }).lean();
    if (persistedErrors.length) {
      matrix = buildErrorReportRows({ rowErrors: persistedErrors });
    } else if (job.rowErrors?.length) {
      matrix = buildErrorReportRows({ rowErrors: buildLegacyJobErrors(job) });
    } else {
      const parsed = parseJobFile(job);
      const validation = await validateRows({
        rows: parsed.rows,
        mapping: job.mapping,
        importMode: "create_update",
        corrections: job.corrections,
      });
      matrix = buildErrorReportRows({ rows: validation.rows, rowErrors: validation.rowErrors });
    }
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
  getJobErrors,
  exportProducts,
  getJob,
  history,
  historyDetail,
  downloadErrorReport,
  downloadJobFile,
};

const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const Product = require("../models/Product");
const Variant = require("../models/Variant");
const Category = require("../models/Category");
const Brand = require("../models/Brand");
const Tag = require("../models/Tag");
const BulkImportJob = require("../models/BulkImportJob");
const { uploadDirFor } = require("../utils/uploadPaths");
const { queueTranslationSync } = require("../utils/translationService");
const { refreshAsync } = require("./productSummary");
const { emitSocketEvent } = require("../utils/emitSocketEvent");
const log = require("../utils/logger");

const normalizeSku = (value) => String(value || "").replace(/\s+/g, " ").trim();

const MAX_ROWS = 5000;
const BATCH_SIZE = 50;
const MAX_ERRORS = 500;

const FIELD_DEFINITIONS = [
  { key: "name", label: "Product Name", required: true, group: "product", synonyms: ["name", "product", "product name", "product_name", "productname", "title", "product title", "item name", "item"] },
  { key: "description", label: "Description", group: "product", synonyms: ["description", "desc", "details", "product description", "product_description", "product details"] },
  { key: "category", label: "Category", required: true, group: "product", synonyms: ["category", "categories", "category name", "category_name", "category_id", "product category"] },
  { key: "brand", label: "Brand", required: true, group: "product", synonyms: ["brand", "brands", "brand name", "brand_name", "brand_id", "manufacturer"] },
  { key: "status", label: "Status", group: "product", synonyms: ["status", "active", "product status"] },
  { key: "tax", label: "Tax (%)", group: "product", synonyms: ["tax", "tax percent", "tax_percentage", "tax rate", "tax (%)"] },
  { key: "tag_names", label: "Tags", group: "product", synonyms: ["tags", "tag", "tag_names", "keywords"] },
  { key: "sku", label: "SKU", required: true, group: "variant", synonyms: ["sku", "variant sku", "code", "product sku", "product code", "item code"] },
  { key: "variant_title", label: "Variant Title", group: "variant", synonyms: ["variant title", "variant_title", "variant", "option"] },
  { key: "selling_price", label: "Price", required: true, group: "variant", synonyms: ["price", "selling price", "selling_price", "sale price", "sale_price", "regular price", "unit price", "amount"] },
  { key: "cost_price", label: "Cost Price", group: "variant", synonyms: ["cost", "cost price", "cost_price", "purchase price", "purchase_price"] },
  { key: "quantity", label: "Stock", required: true, group: "variant", synonyms: ["stock", "quantity", "qty", "stock quantity", "stock_qty", "stock level", "inventory", "inventory quantity"] },
];

const EXPORT_COLUMNS = [
  { key: "name", label: "Product Name" },
  { key: "sku", label: "SKU" },
  { key: "selling_price", label: "Price" },
  { key: "cost_price", label: "Cost Price" },
  { key: "quantity", label: "Stock" },
  { key: "category", label: "Category" },
  { key: "brand", label: "Brand" },
  { key: "description", label: "Description" },
  { key: "status", label: "Status" },
  { key: "tax", label: "Tax (%)" },
  { key: "tags", label: "Tags" },
  { key: "created_at", label: "Created Date" },
];

const normalizeHeader = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

// Synonyms ko bhi normalize karo: "Sale Price" -> "sale_price" aur
// "sale_price" dono same header se match hone chahiye. Pehle sirf key aur
// space-wale synonyms match hote the, is liye "Sale Price" / "Product SKU"
// jaisi common Excel headings miss ho jati thin.
const buildHeaderAliasIndex = () => {
  const index = new Map();
  FIELD_DEFINITIONS.forEach((field) => {
    const aliases = [field.key, ...(field.synonyms || [])];
    aliases.forEach((alias) => {
      const normalized = normalizeHeader(alias);
      if (normalized && !index.has(normalized)) index.set(normalized, field);
    });
  });
  return index;
};

const missingRequiredFields = (mapping = {}) => {
  const mappedTargets = new Set(Object.values(mapping || {}).filter(Boolean));
  return FIELD_DEFINITIONS
    .filter((field) => field.required && !mappedTargets.has(field.key))
    .map((field) => ({ key: field.key, label: field.label }));
};

// Auto-detect + report: mapping, unknown columns, duplicate target columns
// aur required fields jo detect nahi hue. Ek target ke liye sirf pehla match
// liya jata hai taake do columns ghalti se same field par overwrite na karein.
const analyzeColumnMapping = (headers = []) => {
  const aliasIndex = buildHeaderAliasIndex();
  const mapping = {};
  const usedTargets = new Map();
  const unmatchedColumns = [];
  const duplicateColumns = [];

  headers.forEach((header) => {
    const label = String(header ?? "").trim();
    if (!label) return;
    const definition = aliasIndex.get(normalizeHeader(label));
    if (!definition) {
      unmatchedColumns.push(label);
      return;
    }
    if (usedTargets.has(definition.key)) {
      duplicateColumns.push({ column: label, target: definition.key, mappedFrom: usedTargets.get(definition.key) });
      return;
    }
    usedTargets.set(definition.key, label);
    mapping[label] = definition.key;
  });

  return {
    mapping,
    unmatchedColumns,
    duplicateColumns,
    missingRequiredFields: missingRequiredFields(mapping),
  };
};

const autoDetectMapping = (headers = []) => analyzeColumnMapping(headers).mapping;

// Caller-supplied mapping (purane clients) ke liye bhi wahi warnings nikaalo.
const analyzeMapping = (headers = [], mapping = {}) => {
  const usedTargets = new Map();
  const unmatchedColumns = [];
  const duplicateColumns = [];
  const validKeys = new Set(FIELD_DEFINITIONS.map((field) => field.key));

  headers.forEach((header) => {
    const label = String(header ?? "").trim();
    if (!label) return;
    const target = mapping[String(header)];
    if (!target || !validKeys.has(target)) {
      unmatchedColumns.push(label);
      return;
    }
    if (usedTargets.has(target)) {
      duplicateColumns.push({ column: label, target, mappedFrom: usedTargets.get(target) });
      return;
    }
    usedTargets.set(target, label);
  });

  return {
    mapping,
    unmatchedColumns,
    duplicateColumns,
    missingRequiredFields: missingRequiredFields(mapping),
  };
};

const parseUploadedFile = (buffer, fileName = "") => {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("The uploaded file has no worksheets.");
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false, blankrows: false });
  if (!matrix.length) throw new Error("The uploaded file is empty.");

  const headers = matrix[0].map((cell, index) => String(cell || "").trim() || `Column ${index + 1}`);
  const rows = matrix.slice(1, MAX_ROWS + 1).map((cells) => {
    const row = {};
    headers.forEach((header, index) => {
      const value = cells[index];
      row[header] = value === undefined || value === null ? "" : String(value).trim();
    });
    return row;
  });
  return { headers, rows, truncated: matrix.length - 1 > MAX_ROWS };
};

const toNumberValue = (value) => {
  if (value === "" || value === null || value === undefined) return NaN;
  const cleaned = String(value).replace(/,/g, "").replace(/[^\d.\-]/g, "");
  // "abc" jaisi text pehle "" -> Number("") = 0 ban jati thi, jis se invalid
  // price/stock silently valid ho jata tha. Ab koi digit na ho to NaN.
  if (!cleaned || !/\d/.test(cleaned)) return NaN;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : NaN;
};

const splitTags = (value) =>
  String(value || "")
    .split(/[|,]/)
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);

const buildRecord = (row, mapping = {}) => {
  const record = {};
  Object.entries(mapping || {}).forEach(([source, target]) => {
    if (!target || !FIELD_DEFINITIONS.some((field) => field.key === target)) return;
    const raw = row[source];
    if (target === "tag_names") record[target] = splitTags(raw);
    else record[target] = typeof raw === "string" ? raw.trim() : raw;
  });
  return record;
};

// Corrections row number (2-based, jaisa error report me hai) par keyed hoti
// hain aur field key (target) par. buildRecord ke baad apply hoti hain, is liye
// missing mapped columns bhi inline bhare ja sakte hain.
const correctionsForRow = (corrections, rowNumber) => {
  if (!corrections || typeof corrections !== "object") return {};
  return corrections[String(rowNumber)] || corrections[rowNumber] || {};
};

const applyCorrections = (record, corrections = {}) => {
  const applied = new Set();
  Object.entries(corrections || {}).forEach(([key, value]) => {
    if (!FIELD_DEFINITIONS.some((field) => field.key === key)) return;
    if (key === "tag_names") record[key] = Array.isArray(value) ? value : splitTags(value);
    else record[key] = typeof value === "string" ? value.trim() : value;
    applied.add(key);
  });
  return applied;
};

// Frontend ko editable cells ke liye original (pre-number) strings chahiye.
const buildRawValues = (row, mapping = {}, corrections = {}) => {
  const values = {};
  Object.entries(mapping || {}).forEach(([source, target]) => {
    if (!target) return;
    values[target] = row[source] ?? "";
  });
  Object.entries(corrections || {}).forEach(([key, value]) => {
    if (!FIELD_DEFINITIONS.some((field) => field.key === key)) return;
    values[key] = Array.isArray(value) ? value.join("|") : value;
  });
  return values;
};

// Merge (replace nahi) taake frontend sirf badli hui rows bhej sake. `null`
// value us field ki correction hata deti hai (original cell wapas).
const mergeCorrections = (existing = {}, incoming = {}) => {
  const merged = { ...(existing || {}) };
  Object.entries(incoming || {}).forEach(([rowKey, fields]) => {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) return;
    const current = { ...(merged[rowKey] || {}) };
    Object.entries(fields).forEach(([field, value]) => {
      if (!FIELD_DEFINITIONS.some((item) => item.key === field)) return;
      if (value === null || value === undefined) delete current[field];
      else current[field] = Array.isArray(value) ? value.join("|") : value;
    });
    if (Object.keys(current).length) merged[rowKey] = current;
    else delete merged[rowKey];
  });
  return merged;
};

const buildLookups = async () => {
  const [categories, brands] = await Promise.all([
    Category.find({ is_deleted: { $ne: true } }).select("name category_code").lean(),
    Brand.find({ is_deleted: { $ne: true } }).select("name brand_code").lean(),
  ]);
  const byName = (list, codeField) => {
    const map = new Map();
    list.forEach((item) => {
      if (item.name) map.set(String(item.name).trim().toLowerCase(), item._id);
      if (item[codeField]) map.set(String(item[codeField]).trim().toLowerCase(), item._id);
      map.set(String(item._id).toLowerCase(), item._id);
    });
    return map;
  };
  return {
    categories: byName(categories, "category_code"),
    brands: byName(brands, "brand_code"),
  };
};

// Sirf current store ke lookup map me maujood id hi valid hai. Pehle koi bhi
// 24-hex string accept ho jati thi, jis se doosre store ka category/brand id
// import ho sakta tha (tenant write scope stamp hote hue bhi cross-store ref).
const resolveReference = (value, map) => {
  if (!value) return null;
  return map.get(String(value).trim().toLowerCase()) || null;
};

const validateRows = async ({ rows = [], mapping = {}, importMode = "create_update", corrections = {} }) => {
  const lookups = await buildLookups();
  const seenSkus = new Set();
  const results = [];
  // Corrections pehle apply karo taake duplicate-SKU check bhi corrected
  // values par ho, aur missing required fields inline fix ho sakein.
  const prepared = rows.map((row, index) => {
    const rowNumber = index + 2;
    const record = buildRecord(row, mapping);
    const rowCorrections = correctionsForRow(corrections, rowNumber);
    const correctedFields = applyCorrections(record, rowCorrections);
    return {
      row,
      rowNumber,
      record,
      correctedFields,
      rawValues: buildRawValues(row, mapping, rowCorrections),
    };
  });
  const skuSet = new Set(
    prepared
      .map((item) => normalizeSku(item.record.sku))
      .filter(Boolean)
      .map((sku) => sku.toLowerCase())
  );
  const existingDocs = skuSet.size
    ? await Variant.find({ sku: { $in: [...skuSet] }, is_deleted: { $ne: true } })
        .select("sku product_id")
        .lean()
    : [];
  const existingMap = new Map(existingDocs.map((variant) => [String(variant.sku).toLowerCase(), variant]));

  prepared.forEach(({ record, rawValues, rowNumber, correctedFields }) => {
    const rowErrors = [];
    const sku = normalizeSku(record.sku);

    if (!record.name) rowErrors.push({ row: rowNumber, field: "name", message: "Product name is required." });

    const categoryId = resolveReference(record.category, lookups.categories);
    if (!categoryId) rowErrors.push({ row: rowNumber, field: "category", message: "Category is required or does not exist." });

    const brandId = resolveReference(record.brand, lookups.brands);
    if (!brandId) rowErrors.push({ row: rowNumber, field: "brand", message: "Brand is required or does not exist." });

    if (!sku) rowErrors.push({ row: rowNumber, field: "sku", message: "SKU is required." });
    else {
      const skuKey = sku.toLowerCase();
      if (seenSkus.has(skuKey)) rowErrors.push({ row: rowNumber, field: "sku", message: `Duplicate SKU in file: ${sku}` });
      seenSkus.add(skuKey);
    }

    const sellingPrice = toNumberValue(record.selling_price);
    if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
      rowErrors.push({ row: rowNumber, field: "selling_price", message: "Price must be a non-negative number." });
    }
    const costPrice = record.cost_price === "" || record.cost_price === undefined ? 0 : toNumberValue(record.cost_price);
    if (Number.isNaN(costPrice) || costPrice < 0) {
      rowErrors.push({ row: rowNumber, field: "cost_price", message: "Cost price must be a non-negative number." });
    }
    const quantity = toNumberValue(record.quantity);
    if (Number.isNaN(quantity) || !Number.isInteger(quantity) || quantity < 0) {
      rowErrors.push({ row: rowNumber, field: "quantity", message: "Stock must be a whole number." });
    }

    if (record.status && !["active", "inactive"].includes(String(record.status).toLowerCase())) {
      rowErrors.push({ row: rowNumber, field: "status", message: "Status must be active or inactive." });
    }
    const tax = record.tax === "" || record.tax === undefined ? 0 : toNumberValue(record.tax);
    if (Number.isNaN(tax) || tax < 0 || tax > 100) {
      rowErrors.push({ row: rowNumber, field: "tax", message: "Tax must be between 0 and 100." });
    }

    const existing = sku ? existingMap.get(sku.toLowerCase()) || null : null;
    let action = existing ? "update" : "create";
    if (importMode === "create_only" && existing) {
      rowErrors.push({ row: rowNumber, field: "sku", message: `SKU already exists: ${sku}` });
    }
    if (importMode === "update_only" && !existing) {
      rowErrors.push({ row: rowNumber, field: "sku", message: `No existing product for SKU: ${sku}` });
    }

    results.push({
      row: rowNumber,
      record: { ...record, category_id: categoryId, brand_id: brandId, selling_price: sellingPrice, cost_price: costPrice, quantity, tax },
      rawValues,
      corrected: correctedFields.size > 0,
      correctedFields: [...correctedFields],
      existing: Boolean(existing),
      existingProductId: existing ? String(existing.product_id) : null,
      action,
      rowErrors,
    });
  });

  const valid = results.filter((item) => item.rowErrors.length === 0);
  const duplicateRows = results.filter((item) => item.rowErrors.some((error) => error.message.startsWith("Duplicate SKU"))).length;
  const totalErrors = results.reduce((sum, item) => sum + item.rowErrors.length, 0);
  const correctedRows = results.filter((item) => item.corrected && item.rowErrors.length === 0).length;
  return {
    rows: results,
    summary: {
      totalRows: results.length,
      validRows: valid.length,
      invalidRows: results.length - valid.length,
      newProducts: valid.filter((item) => item.action === "create").length,
      productsToUpdate: valid.filter((item) => item.action === "update").length,
      duplicateRows,
      totalErrors,
      correctedRows,
    },
    rowErrors: results.flatMap((item) => item.rowErrors).slice(0, MAX_ERRORS),
  };
};

const csvCell = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
};

const toCsv = (rows) => rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

const jobFilePath = (job, prefix) => {
  const dir = uploadDirFor({ store: { _id: job.storeId } }, "bulk-products", String(job._id));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${prefix}-${job._id}.csv`);
};

const storeUploadedFile = (job, buffer) => {
  const target = jobFilePath(job, "source");
  fs.writeFileSync(target, buffer);
  job.originalPath = target;
  return target;
};

// Preview/corrections/confirm sab stored source file dobara parse karte hain;
// client par trust nahi. File missing ho to throw karta hai.
const parseJobFile = (job) => {
  if (!job || !job.originalPath || !fs.existsSync(job.originalPath)) {
    throw new Error("Source file is no longer available.");
  }
  return parseUploadedFile(fs.readFileSync(job.originalPath), job.fileName);
};

const writeErrorReport = async (job, validation) => {
  const rows = [["Row", "Field", "Message"]];
  validation.rowErrors.forEach((error) => rows.push([error.row, error.field, error.message]));
  const target = jobFilePath(job, "rowErrors");
  fs.writeFileSync(target, `\uFEFF${toCsv(rows)}`, "utf8");
  job.errorReportPath = target;
  return target;
};

const resolveTags = async (names = []) => {
  const ids = [];
  for (const name of names || []) {
    const tag = await Tag.findOneAndUpdate(
      { name: String(name).trim().toLowerCase() },
      { $setOnInsert: { name: String(name).trim().toLowerCase() } },
      { new: true, upsert: true }
    );
    if (tag?._id) ids.push(tag._id);
  }
  return ids;
};

const processBatch = async (items, stats) => {
  for (const item of items) {
    try {
      const record = item.record;
      if (item.action === "update" && item.existingProductId) {
        const product = await Product.findById(item.existingProductId);
        if (!product) {
          stats.failed += 1;
          continue;
        }
        if (record.name) product.name = record.name;
        if (record.description !== undefined) product.description = record.description || "";
        if (record.category_id) product.category_id = record.category_id;
        if (record.brand_id) product.brand_id = record.brand_id;
        if (record.status) product.status = record.status;
        if (record.tax !== undefined) product.tax = record.tax;
        if (Array.isArray(record.tag_names)) product.tag_ids = await resolveTags(record.tag_names);
        product.updatedby = stats.actorId || null;
        await product.save();

        const variant = await Variant.findOne({ product_id: product._id, sku: normalizeSku(record.sku) });
        if (variant) {
          if (record.variant_title) variant.title = record.variant_title;
          if (record.description !== undefined) variant.description = record.description || "";
          if (record.selling_price !== undefined) variant.selling_price = record.selling_price;
          if (record.cost_price !== undefined) variant.cost_price = record.cost_price;
          if (record.quantity !== undefined) variant.quantity = record.quantity;
          variant.updatedby = stats.actorId || null;
          await variant.save();
        }
        stats.updated += 1;
      } else {
        const product = await Product.create({
          name: record.name,
          description: record.description || "",
          category_id: record.category_id,
          brand_id: record.brand_id,
          status: record.status || "active",
          tax: record.tax || 0,
          tag_ids: await resolveTags(record.tag_names),
          createdby: stats.actorId || null,
        });
        await Variant.create({
          product_id: product._id,
          sku: normalizeSku(record.sku),
          title: record.variant_title || record.name,
          description: record.description || "",
          selling_price: record.selling_price || 0,
          cost_price: record.cost_price || 0,
          quantity: record.quantity || 0,
          createdby: stats.actorId || null,
        });
        queueTranslationSync(Product, product._id);
        refreshAsync(product._id);
        stats.created += 1;
      }
    } catch (error) {
      stats.failed += 1;
      stats.rowErrors.push({ row: item.row, field: "import", message: "This row could not be saved." });
      log.warn({ err: error, row: item.row }, "[bulkImport] row failed");
    }
  }
};

const processImportJob = async (jobId) => {
  const job = await BulkImportJob.findById(jobId);
  if (!job || job.operationType !== "import") return null;
  if (["processing", "completed", "completed_with_errors"].includes(job.status)) return job;

  job.status = "processing";
  job.progress = 0;
  await job.save();

  const stats = { created: 0, updated: 0, failed: 0, skipped: 0, actorId: job.createdby, rowErrors: [] };
  try {
    const parsed = parseJobFile(job);
    const validation = await validateRows({
      rows: parsed.rows,
      mapping: job.mapping,
      importMode: job.importMode,
      corrections: job.corrections,
    });
    const validRows = validation.rows.filter((item) => item.rowErrors.length === 0);
    job.totalRows = validation.summary.totalRows;
    job.validRows = validation.summary.validRows;
    job.invalidRows = validation.summary.invalidRows;
    job.duplicateRows = validation.summary.duplicateRows;
    job.totalErrors = validation.summary.totalErrors;
    job.correctedRows = validation.summary.correctedRows;

    for (let index = 0; index < validRows.length; index += BATCH_SIZE) {
      await processBatch(validRows.slice(index, index + BATCH_SIZE), stats);
      job.progress = Math.round(((index + BATCH_SIZE) / Math.max(validRows.length, 1)) * 100);
      await job.save();
    }
    job.skippedCount = validation.summary.invalidRows;
    job.failedCount = stats.failed;
    job.successCount = stats.created;
    job.updatedCount = stats.updated;
    job.rowErrors = [...validation.rowErrors, ...stats.rowErrors].slice(0, MAX_ERRORS);
    await writeErrorReport(job, { rowErrors: job.rowErrors });
    job.status = job.rowErrors.length ? "completed_with_errors" : "completed";
    job.progress = 100;
    job.completedAt = new Date();
    await job.save();
    emitSocketEvent("productCreated", { bulk: true, created: stats.created, updated: stats.updated });
  } catch (error) {
    log.error({ err: error, jobId }, "[bulkImport] job failed");
    job.status = "failed";
    job.message = "Import failed. Please try again.";
    job.completedAt = new Date();
    await job.save();
  }
  return BulkImportJob.findById(jobId);
};

const buildExportRows = async (products = [], columns = []) => {
  const productIds = products.map((product) => product._id);
  const variants = productIds.length
    ? await Variant.find({ product_id: { $in: productIds }, is_deleted: { $ne: true } }).select("product_id sku selling_price cost_price quantity").lean()
    : [];
  const primaryByProduct = new Map();
  variants.forEach((variant) => {
    const key = String(variant.product_id);
    if (!primaryByProduct.has(key)) primaryByProduct.set(key, variant);
  });
  const populated = await Product.populate(products, [
    { path: "category_id", select: "name" },
    { path: "brand_id", select: "name" },
  ]);
  return populated.map((product, index) => {
    const variant = primaryByProduct.get(String(product._id)) || {};
    const row = {};
    columns.forEach((column) => {
      switch (column) {
        case "name": row[column] = product.name; break;
        case "sku": row[column] = variant.sku || ""; break;
        case "selling_price": row[column] = variant.selling_price ?? ""; break;
        case "cost_price": row[column] = variant.cost_price ?? ""; break;
        case "quantity": row[column] = variant.quantity ?? ""; break;
        case "category": row[column] = product.category_id?.name || ""; break;
        case "brand": row[column] = product.brand_id?.name || ""; break;
        case "description": row[column] = product.description || ""; break;
        case "status": row[column] = product.status; break;
        case "tax": row[column] = product.tax ?? 0; break;
        case "tags": row[column] = (product.tag_ids || []).join("|"); break;
        case "created_at": row[column] = product.created_at ? new Date(product.created_at).toISOString() : ""; break;
        default: row[column] = "";
      }
    });
    row.__index = index;
    return row;
  });
};

const writeExportFile = (job, rows, columns, format) => {
  const suffix = format === "xlsx" ? "xlsx" : "csv";
  const dir = uploadDirFor({ store: { _id: job.storeId } }, "bulk-products", String(job._id));
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `export-${job._id}.${suffix}`);
  if (format === "xlsx") {
    const sheet = XLSX.utils.json_to_sheet(rows, { header: columns });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Products");
    XLSX.writeFile(workbook, target);
  } else {
    const lines = [columns.map((column) => column).join(",")];
    rows.forEach((row) => lines.push(columns.map((column) => csvCell(row[column])).join(",")));
    fs.writeFileSync(target, `\uFEFF${lines.join("\r\n")}`, "utf8");
  }
  return target;
};

const processExportJob = async (jobId) => {
  const job = await BulkImportJob.findById(jobId);
  if (!job || job.operationType !== "export") return null;
  if (["processing", "completed", "completed_with_errors"].includes(job.status)) return job;
  job.status = "processing";
  await job.save();

  try {
    const filters = job.filters || {};
    const query = { is_deleted: { $ne: true } };
    if (filters.category_id) query.category_id = filters.category_id;
    if (filters.brand_id) query.brand_id = filters.brand_id;
    if (filters.status && ["active", "inactive"].includes(filters.status)) query.status = filters.status;
    if (filters.stock_status === "in_stock") query.in_stock = true;
    if (filters.stock_status === "out_of_stock") query.in_stock = false;
    if (filters.search) {
      const escaped = String(filters.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.search_text = { $regex: escaped, $options: "i" };
    }
    if (filters.ids?.length) query._id = { $in: filters.ids };
    if (filters.date_from || filters.date_to) {
      query.created_at = {};
      if (filters.date_from) query.created_at.$gte = new Date(filters.date_from);
      if (filters.date_to) query.created_at.$lte = new Date(`${filters.date_to}T23:59:59.999Z`);
    }

    const products = await Product.find(query).sort({ created_at: -1, _id: -1 }).limit(MAX_ROWS).lean();
    const columns = job.columns?.length ? job.columns : EXPORT_COLUMNS.map((column) => column.key);
    const rows = await buildExportRows(products, columns);
    job.exportedPath = writeExportFile(job, rows, columns, job.format);
    job.totalRows = rows.length;
    job.successCount = rows.length;
    job.status = rows.length ? "completed" : "completed_with_errors";
    job.message = rows.length ? "" : "No products matched the selected filters.";
    job.completedAt = new Date();
    job.progress = 100;
    await job.save();
  } catch (error) {
    log.error({ err: error, jobId }, "[bulkExport] job failed");
    job.status = "failed";
    job.message = "Export failed. Please try again.";
    job.completedAt = new Date();
    await job.save();
  }
  return BulkImportJob.findById(jobId);
};

const buildTemplate = (format = "csv") => {
  const columns = FIELD_DEFINITIONS.map((field) => field.key);
  const sample = {
    name: "Sample Product",
    description: "Optional description",
    category: "Existing category name",
    brand: "Existing brand name",
    status: "active",
    tax: 0,
    tag_names: "tag1|tag2",
    sku: "SAMPLE-SKU-1",
    variant_title: "Default",
    selling_price: 100,
    cost_price: 60,
    quantity: 10,
  };
  if (format === "xlsx") {
    const sheet = XLSX.utils.json_to_sheet([sample], { header: columns });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Products");
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  }
  const lines = [columns.join(","), columns.map((column) => csvCell(sample[column] ?? "")).join(",")];
  return Buffer.from(`\uFEFF${lines.join("\r\n")}`, "utf8");
};

module.exports = {
  FIELD_DEFINITIONS,
  EXPORT_COLUMNS,
  MAX_ROWS,
  autoDetectMapping,
  analyzeColumnMapping,
  analyzeMapping,
  missingRequiredFields,
  parseUploadedFile,
  validateRows,
  buildRecord,
  applyCorrections,
  mergeCorrections,
  parseJobFile,
  csvCell,
  storeUploadedFile,
  writeErrorReport,
  processImportJob,
  processExportJob,
  buildTemplate,
  buildLookups,
};

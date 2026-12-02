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
const { getStoreId } = require("../utils/tenantContext");

const normalizeSku = (value) => String(value || "").replace(/\s+/g, " ").trim();
const SKU_COLLATION = { locale: "en", strength: 2 };
const normalizeImportStatus = (value, fallback = "active") => {
  const status = String(value || "").trim().toLowerCase();
  return ["active", "inactive"].includes(status) ? status : fallback;
};

const MAX_ROWS = 5000;
const BATCH_SIZE = 50;
const MAX_ERRORS = 500;

// Har field ka ek hi maqsad hai. naye aliases sirf compatible columns ke
// liye hain — mismatched data ko kabhi kisi doosre field par map nahi karte.
const FIELD_DEFINITIONS = [
  { key: "name", label: "Product Name", required: true, group: "product", example: "Anker USB-C Cable", synonyms: ["name", "product", "product name", "product_name", "productname", "title", "product title", "item name", "item"] },
  { key: "description", label: "Description", group: "product", example: "Braided fast-charging cable", synonyms: ["description", "desc", "details", "product description", "product_description", "product details"] },
  { key: "category", label: "Category", required: true, group: "product", example: "Cables", synonyms: ["category", "categories", "category name", "category_name", "category_id", "product category"] },
  { key: "brand", label: "Brand", required: true, group: "product", example: "Anker", synonyms: ["brand", "brands", "brand name", "brand_name", "brand_id", "manufacturer"] },
  { key: "status", label: "Status", group: "product", example: "active", synonyms: ["status", "active", "product status"] },
  { key: "tax", label: "Tax (%)", group: "product", example: "0", synonyms: ["tax", "tax percent", "tax_percentage", "tax rate", "tax (%)"] },
  { key: "tag_names", label: "Tags", group: "product", example: "fast-charging|usb-c", synonyms: ["tags", "tag", "tag_names", "keywords"] },
  { key: "sku", label: "SKU", required: true, group: "variant", example: "ANK-USB-C-1M", synonyms: ["sku", "variant sku", "code", "product sku", "product code", "item code"] },
  { key: "variant_title", label: "Variant Title", required: true, group: "variant", example: "1 metre", synonyms: ["variant title", "variant_title", "variant name", "variant", "option"] },
  { key: "variant_description", label: "Variant Description", group: "variant", example: "1 metre black cable", synonyms: ["variant description", "variant_description", "option description", "variant details", "variant detail"] },
  { key: "selling_price", label: "Price", required: true, group: "variant", example: "1299", synonyms: ["price", "selling price", "selling_price", "sale price", "sale_price", "regular price", "unit price", "amount", "product price", "price pkr", "price (pkr)", "selling price pkr", "selling price (pkr)", "retail price"] },
  { key: "compare_at_price", label: "Compare-at Price", group: "variant", example: "1599", synonyms: ["compare at price", "compare_at_price", "compare-at price", "original price", "old price", "was price"] },
  { key: "cost_price", label: "Cost Price", group: "variant", example: "800", synonyms: ["cost", "cost price", "cost_price", "purchase price", "purchase_price", "buying price", "wholesale price"] },
  { key: "quantity", label: "Stock", required: true, group: "variant", example: "10", synonyms: ["stock", "quantity", "qty", "stock quantity", "stock_qty", "stock level", "inventory", "inventory quantity"] },
  { key: "barcode", label: "Barcode", group: "variant", example: "8901234567890", synonyms: ["barcode", "bar code", "upc", "ean", "gtin", "barcode number"] },
  { key: "weight", label: "Weight", group: "variant", example: "0.25", synonyms: ["weight", "product weight", "shipping weight", "weight kg", "weight (kg)", "weight g", "weight (g)"] },
  { key: "image_url", label: "Image URL", group: "variant", example: "https://example.com/image.jpg", synonyms: ["image url", "image_url", "image", "image link", "photo url", "product image", "image url 1"] },
  { key: "variant_option1_name", label: "Variant Option 1 Name", group: "variant", example: "Colour", synonyms: ["variant option 1 name", "option 1 name", "attribute 1 name", "variant option name 1"] },
  { key: "variant_option1_value", label: "Variant Option 1 Value", group: "variant", example: "Black", synonyms: ["variant option 1 value", "option 1 value", "attribute 1 value", "variant option value 1"] },
  { key: "variant_option2_name", label: "Variant Option 2 Name", group: "variant", example: "Length", synonyms: ["variant option 2 name", "option 2 name", "attribute 2 name", "variant option name 2"] },
  { key: "variant_option2_value", label: "Variant Option 2 Value", group: "variant", example: "1 metre", synonyms: ["variant option 2 value", "option 2 value", "attribute 2 value", "variant option value 2"] },
];

const EXPORT_COLUMNS = [
  { key: "name", label: "Product Name" },
  { key: "sku", label: "SKU" },
  { key: "variant_title", label: "Variant Title" },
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
    const normalized = normalizeHeader(label);
    if (!normalized) return;
    const definition = aliasIndex.get(normalized);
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
    if (!normalizeHeader(label)) return;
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
  if (Object.prototype.hasOwnProperty.call(incoming || {}, "__manualRows")) {
    merged.__manualRows = Array.isArray(incoming.__manualRows)
      ? incoming.__manualRows.map((row) => ({
          id: String(row?.id || ""),
          values: Object.fromEntries(Object.entries(row?.values || {}).filter(([key]) =>
            FIELD_DEFINITIONS.some((field) => field.key === key)
          )),
        })).filter((row) => row.id)
      : [];
  }
  Object.entries(incoming || {}).forEach(([rowKey, fields]) => {
    if (rowKey === "__manualRows") return;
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
  const byId = (list) => new Map(list.map((item) => [String(item._id), item.name]));
  return {
    categories: byName(categories, "category_code"),
    brands: byName(brands, "brand_code"),
    categoryNames: byId(categories),
    brandNames: byId(brands),
  };
};

// Sirf current store ke lookup map me maujood id hi valid hai. Pehle koi bhi
// 24-hex string accept ho jati thi, jis se doosre store ka category/brand id
// import ho sakta tha (tenant write scope stamp hote hue bhi cross-store ref).
const resolveReference = (value, map) => {
  if (!value) return null;
  return map.get(String(value).trim().toLowerCase()) || null;
};

const isEmptyValue = (value) => value === undefined || value === null || String(value).trim() === "";

const looksLikeObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value || "").trim());

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeReferenceName = (value) => String(value || "").replace(/\s+/g, " ").trim();

const referenceCodeBase = (name, fallback) => {
  const base = normalizeReferenceName(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || fallback;
};

// Preview "valid" dikhata hai lekin product/variant sirf final confirm par
// bante hain. Is liye missing category/brand ko preview me create nahi karte —
// sirf autoCreate annotation dete hain. Actual create processImportJob me hota
// hai taake preview se catalogue ganda na ho.
const ensureReference = async ({ model, codeField, name, fallbackCode, actorId }) => {
  const clean = normalizeReferenceName(name);
  if (!clean) return null;
  const nameQuery = { name: { $regex: `^${escapeRegex(clean)}$`, $options: "i" }, is_deleted: { $ne: true } };
  const existing = await model.findOne(nameQuery);
  if (existing?._id) return existing._id;

  const base = referenceCodeBase(clean, fallbackCode);
  let code = base;
  let suffix = 1;
  while (suffix <= 200 && (await model.exists({ [codeField]: code }))) {
    suffix += 1;
    code = `${base}-${suffix}`.slice(0, 60);
  }
  try {
    const doc = await model.create({ [codeField]: code, name: clean, createdby: actorId || null });
    return doc._id;
  } catch (error) {
    if (error?.code === 11000) {
      const retry = await model.findOne(nameQuery);
      if (retry?._id) return retry._id;
    }
    log.warn({ err: error, name: clean }, "[bulkImport] reference auto-create failed");
    return null;
  }
};

const fieldLabelFor = (key) => FIELD_DEFINITIONS.find((field) => field.key === key)?.label || key;

const ROW_ERROR_SUGGESTIONS = {
  name: "Enter the product name.",
  variant_title: "Enter the variant title.",
  category: "Type a category name. New categories are created automatically.",
  brand: "Type a brand name. New brands are created automatically.",
  sku: "Enter a unique SKU for this row.",
  selling_price: "Enter a price, for example 1299.",
  compare_at_price: "Enter a compare-at price, for example 1599.",
  cost_price: "Enter a cost price, for example 800.",
  quantity: "Enter a whole number, for example 10.",
  status: "Use active or inactive.",
  tax: "Enter a tax between 0 and 100.",
  weight: "Enter a weight, for example 0.25.",
  image_url: "Use a full image link starting with http:// or https://.",
};

const errorTypeFor = ({ field, kind, code } = {}) => {
  const key = String(field || "").toLowerCase();
  const type = String(kind || "").toLowerCase();
  if (key === "sku" && ["duplicate", "11000", "duplicate_key"].includes(type)) return "duplicate_sku";
  if (key === "sku" && ["empty", "missing_column", "required"].includes(type)) return "missing_sku";
  if (key === "name" && ["empty", "missing_column", "required"].includes(type)) return "missing_product_name";
  if (type === "database_validation" || /validation|mongo|11000/i.test(String(code || ""))) return "database_validation";
  if (["selling_price", "cost_price", "compare_at_price"].includes(key)) return "invalid_price";
  if (key === "category") return "invalid_category";
  if (key === "brand") return "invalid_brand";
  if (["quantity", "stock"].includes(key)) return "invalid_stock";
  if (FIELD_DEFINITIONS.some((fieldDefinition) => fieldDefinition.key === key && fieldDefinition.group === "variant")) return "variant_errors";
  return "other_errors";
};

const rowSaveErrors = (error, item) => {
  const validationErrors = error?.name === "ValidationError" ? Object.values(error.errors || {}) : [];
  if (validationErrors.length) {
    return validationErrors.map((validationError) => {
      const field = validationError.path || "import";
      const label = fieldLabelFor(field);
      const kind = validationError.kind || "database_validation";
      const message = kind === "required"
        ? `${label} is required.`
        : field === "status" && kind === "enum"
          ? "Choose Active or Inactive."
          : `${label} is not valid.`;
      return {
        row: item.row,
        field,
        fieldLabel: label,
        kind: "database_validation",
        code: String(kind),
        errorType: errorTypeFor({ field, kind: "database_validation", code: kind }),
        message,
        suggested: field === "status" ? "Use Active or Inactive." : ROW_ERROR_SUGGESTIONS[field] || `Review the ${label.toLowerCase()} value.`,
        name: item.record?.name || "",
        sku: item.record?.sku || "",
        status: "failed",
      };
    });
  }

  const duplicate = Number(error?.code) === 11000;
  const field = duplicate && error?.keyPattern?.sku ? "sku" : Object.keys(error?.keyPattern || {})[0] || error?.path || "import";
  const label = fieldLabelFor(field);
  const message = duplicate && field === "sku"
    ? "This SKU already exists in this store."
    : error?.name === "CastError"
      ? `Enter a valid ${label.toLowerCase()}.`
      : "The row could not be saved because of a database validation issue.";
  return [{
    row: item.row,
    field,
    fieldLabel: label,
    kind: duplicate ? "duplicate" : "database_validation",
    code: duplicate ? "11000" : String(error?.code || error?.name || "DATABASE_VALIDATION"),
    errorType: errorTypeFor({ field, kind: duplicate ? "duplicate" : "database_validation", code: error?.code || error?.name }),
    message,
    suggested: duplicate && field === "sku" ? ROW_ERROR_SUGGESTIONS.sku : ROW_ERROR_SUGGESTIONS[field] || "Review this row and try again.",
    name: item.record?.name || "",
    sku: item.record?.sku || "",
    status: "failed",
  }];
};

const validateRows = async ({ rows = [], mapping = {}, corrections = {} }) => {
  const lookups = await buildLookups();
  const manualRows = Array.isArray(corrections?.__manualRows) ? corrections.__manualRows : [];
  const mappedTargets = new Set(Object.values(mapping || {}).filter(Boolean));
  manualRows.forEach((item) => Object.keys(item?.values || {}).forEach((key) => mappedTargets.add(key)));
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
      displayNumber: index + 1,
      record,
      correctedFields,
      rawValues: buildRawValues(row, mapping, rowCorrections),
      manual: false,
      manualId: null,
    };
  });
  manualRows.forEach((manualRow, index) => {
    const manualId = String(manualRow?.id || "");
    if (!manualId) return;
    const rowNumber = rows.length + index + 2;
    const record = {};
    Object.entries(manualRow.values || {}).forEach(([key, value]) => {
      if (FIELD_DEFINITIONS.some((field) => field.key === key)) record[key] = value;
    });
    const rowCorrections = correctionsForRow(corrections, `manual:${manualId}`);
    const correctedFields = applyCorrections(record, rowCorrections);
    const rawValues = { ...record };
    prepared.push({
      row: {}, rowNumber, record, correctedFields, rawValues,
      displayNumber: rows.length + index + 1,
      manual: true, manualId,
    });
  });

  // SKU is required and must be unique inside the file. Do not auto-fill or
  // auto-generate: an empty/duplicate SKU is a row error the admin must fix.
  const allSkus = prepared.map((item) => normalizeSku(item.record.sku)).filter(Boolean);
  const skuCountMap = new Map();
  allSkus.forEach((sku) => {
    const key = sku.toLowerCase();
    skuCountMap.set(key, (skuCountMap.get(key) || 0) + 1);
  });

  // Existing SKUs in this store are valid update targets; they are not
  // duplicates. Only repeated values within the uploaded file are errors.
  const storeId = getStoreId();
  const existingMap = new Map();
  if (storeId && allSkus.length) {
    const dbSkus = await Variant.find({
      sku: { $in: [...new Set(allSkus)] },
      is_deleted: { $ne: true },
    }).collation(SKU_COLLATION).lean();
    dbSkus.forEach((variant) => {
      existingMap.set(String(variant.sku).toLowerCase(), variant);
    });
  }
  const existingProductIds = [...new Set([...existingMap.values()].map((variant) => String(variant.product_id)))];
  const existingProducts = existingProductIds.length
    ? await Product.find({ _id: { $in: existingProductIds }, is_deleted: { $ne: true } }).lean()
    : [];
  const existingProductMap = new Map(existingProducts.map((product) => [String(product._id), product]));
  const existingTagIds = [...new Set(existingProducts.flatMap((product) => (product.tag_ids || []).map(String)))];
  const existingTags = existingTagIds.length
    ? await Tag.find({ _id: { $in: existingTagIds } }).select("name").lean()
    : [];
  const existingTagNames = new Map(existingTags.map((tag) => [String(tag._id), tag.name]));

  for (const item of prepared) {
    const { record, rawValues, rowNumber, displayNumber, correctedFields, manual, manualId } = item;
    const rowErrors = [];
    const autoCreate = {};
    const sku = normalizeSku(record.sku);
    const existing = sku ? existingMap.get(sku.toLowerCase()) || null : null;
    const existingProduct = existing ? existingProductMap.get(String(existing.product_id)) : null;

    if (existing && existingProduct) {
      const attributes = existing.attributes || {};
      const existingValues = {
        name: existingProduct.name,
        description: existingProduct.description || "",
        category: lookups.categoryNames.get(String(existingProduct.category_id)) || String(existingProduct.category_id || ""),
        brand: lookups.brandNames.get(String(existingProduct.brand_id)) || String(existingProduct.brand_id || ""),
        status: existingProduct.status || "active",
        tax: existingProduct.tax ?? 0,
        tag_names: (existingProduct.tag_ids || []).map((id) => existingTagNames.get(String(id))).filter(Boolean),
        variant_title: existing.title,
        variant_description: existing.description || "",
        selling_price: existing.selling_price,
        cost_price: existing.cost_price,
        quantity: existing.quantity,
        compare_at_price: attributes.compare_at_price,
        weight: attributes.weight,
        barcode: attributes.barcode,
        image_url: attributes.image_url,
        variant_option1_name: attributes.option1_name,
        variant_option1_value: attributes.option1_value,
        variant_option2_name: attributes.option2_name,
        variant_option2_value: attributes.option2_value,
      };
      Object.entries(existingValues).forEach(([key, value]) => {
        if (value === undefined || correctedFields.has(key) || !isEmptyValue(record[key])) return;
        record[key] = value;
        rawValues[key] = Array.isArray(value) ? value.join("|") : value;
      });
    }
    const name = normalizeSku(record.name);

    const addError = (field, kind, message, suggested) => {
      rowErrors.push({
        row: rowNumber,
        field,
        fieldLabel: fieldLabelFor(field),
        kind,
        message,
        suggested: suggested || ROW_ERROR_SUGGESTIONS[field] || "",
        name,
        sku,
      });
    };
    const isMissingColumn = (key) => !mappedTargets.has(key);
    const columnMissingMessage = (label, fallback) =>
      isMissingColumn(fallback) ? `${label} column is missing from your file.` : `${label} is required.`;

    if (isEmptyValue(record.name)) addError("name", isMissingColumn("name") ? "missing_column" : "empty", columnMissingMessage("Product Name", "name"));
    if (isEmptyValue(record.variant_title)) addError("variant_title", isMissingColumn("variant_title") ? "missing_column" : "empty", columnMissingMessage("Variant Title", "variant_title"));
    if (!sku) addError("sku", isMissingColumn("sku") ? "missing_column" : "empty", columnMissingMessage("SKU", "sku"));
    if (sku && (skuCountMap.get(sku.toLowerCase()) || 0) > 1) {
      addError("sku", "duplicate", `Duplicate SKU in file: ${sku}.`);
    }

    const categoryId = resolveReference(record.category, lookups.categories);
    if (isEmptyValue(record.category)) {
      addError("category", isMissingColumn("category") ? "missing_column" : "empty", columnMissingMessage("Category", "category"));
    } else if (!categoryId) {
      if (looksLikeObjectId(record.category)) addError("category", "invalid", "Category ID was not found in this store.");
      else autoCreate.category = normalizeReferenceName(record.category);
    }

    const brandId = resolveReference(record.brand, lookups.brands);
    if (isEmptyValue(record.brand)) {
      addError("brand", isMissingColumn("brand") ? "missing_column" : "empty", columnMissingMessage("Brand", "brand"));
    } else if (!brandId) {
      if (looksLikeObjectId(record.brand)) addError("brand", "invalid", "Brand ID was not found in this store.");
      else autoCreate.brand = normalizeReferenceName(record.brand);
    }

    const sellingPriceEmpty = isEmptyValue(record.selling_price);
    const sellingPrice = toNumberValue(record.selling_price);
    if (sellingPriceEmpty) {
      addError("selling_price", isMissingColumn("selling_price") ? "missing_column" : "empty", columnMissingMessage("Price", "selling_price"));
    } else if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
      addError("selling_price", "invalid", "Price must be a non-negative number.");
    }

    const costEmpty = isEmptyValue(record.cost_price);
    const costPrice = costEmpty ? 0 : toNumberValue(record.cost_price);
    if (!costEmpty && (Number.isNaN(costPrice) || costPrice < 0)) addError("cost_price", "invalid", "Cost price must be a non-negative number.");

    const compareEmpty = isEmptyValue(record.compare_at_price);
    const compareAtPrice = compareEmpty ? null : toNumberValue(record.compare_at_price);
    if (!compareEmpty && (Number.isNaN(compareAtPrice) || compareAtPrice < 0)) {
      addError("compare_at_price", "invalid", "Compare-at price must be a non-negative number.");
    }

    const quantityEmpty = isEmptyValue(record.quantity);
    const quantity = toNumberValue(record.quantity);
    if (quantityEmpty) {
      addError("quantity", isMissingColumn("quantity") ? "missing_column" : "empty", columnMissingMessage("Stock", "quantity"));
    } else if (Number.isNaN(quantity) || !Number.isInteger(quantity) || quantity < 0) {
      addError("quantity", "invalid", "Stock must be a whole number.");
    }

    const weightEmpty = isEmptyValue(record.weight);
    const weight = weightEmpty ? null : toNumberValue(record.weight);
    if (!weightEmpty && (Number.isNaN(weight) || weight < 0)) addError("weight", "invalid", "Weight must be a non-negative number.");

    // Status: missing/empty → active (schema default), valid active/inactive → preserve,
    // invalid → fall back to active. Never block validation.
    const statusWasProvided = !isEmptyValue(record.status) && ["active", "inactive"].includes(String(record.status).toLowerCase());
    if (!statusWasProvided) {
      // leave record.status as‑is; mongoose schema default "active" will apply on create.
      // For update we simply don’t touch product.status here; the caller will decide.
    } else {
      // valid value – keep it.
    }

    const taxEmpty = isEmptyValue(record.tax);
    const tax = taxEmpty ? 0 : toNumberValue(record.tax);
    if (!taxEmpty && (Number.isNaN(tax) || tax < 0 || tax > 100)) addError("tax", "invalid", "Tax must be between 0 and 100.");

    if (!isEmptyValue(record.image_url) && !/^https?:\/\//i.test(String(record.image_url).trim())) {
      addError("image_url", "invalid", "Image URL must start with http:// or https://.");
    }

    const action = existing ? "update" : "create";

    results.push({
      row: rowNumber,
      displayNumber,
      manual: Boolean(manual),
      manualId: manualId || null,
      record: {
        ...record,
        category_id: categoryId,
        brand_id: brandId,
        selling_price: Number.isNaN(sellingPrice) ? null : sellingPrice,
        cost_price: Number.isNaN(costPrice) ? 0 : costPrice,
        quantity: Number.isNaN(quantity) ? null : quantity,
        tax: Number.isNaN(tax) ? 0 : tax,
        compare_at_price: compareAtPrice,
        weight,
      },
      rawValues,
      corrected: correctedFields.size > 0,
      correctedFields: [...correctedFields],
      autoCreate,
      existing: Boolean(existing),
      existingProductId: existing ? String(existing.product_id) : null,
      action,
      rowErrors,
    });
  }

  const valid = results.filter((item) => item.rowErrors.length === 0);
  const duplicateRows = results.filter((item) => item.rowErrors.some((error) => error.kind === "duplicate")).length;
  const totalErrors = results.reduce((sum, item) => sum + item.rowErrors.length, 0);
  const correctedRows = results.filter((item) => item.corrected && item.rowErrors.length === 0).length;
  const autoCreateCategories = new Set(results.filter((item) => item.autoCreate.category).map((item) => item.autoCreate.category.toLowerCase()));
  const autoCreateBrands = new Set(results.filter((item) => item.autoCreate.brand).map((item) => item.autoCreate.brand.toLowerCase()));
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
      autoCreateCategoryRows: results.filter((item) => item.autoCreate.category).length,
      autoCreateBrandRows: results.filter((item) => item.autoCreate.brand).length,
      autoCreateCategories: autoCreateCategories.size,
      autoCreateBrands: autoCreateBrands.size,
      autoCreateCategoryNames: [...autoCreateCategories],
      autoCreateBrandNames: [...autoCreateBrands],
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
  return target;
};

// Preview/corrections/confirm sab stored source file dobara parse karte hain;
// client par trust nahi. File missing ho to throw karta hai. Path DB me store
// nahi hota — job id se deterministic rehta hai.
const parseJobFile = (job) => {
  if (!job) throw new Error("Source file is no longer available.");
  const target = jobFilePath(job, "source");
  if (!fs.existsSync(target)) throw new Error("Source file is no longer available.");
  return parseUploadedFile(fs.readFileSync(target), job.fileName);
};

const buildErrorReportRows = ({ rows = [], rowErrors = [] } = {}) => {
  const rowInfo = new Map();
  rows.forEach((item) => {
    rowInfo.set(String(item.row), { name: item.record?.name || "", sku: item.record?.sku || "" });
  });
  const seen = new Set();
  const matrix = [["Row", "Product Name", "SKU", "Field", "Error", "Suggested Correction"]];
  (rowErrors || []).forEach((error) => {
    const info = rowInfo.get(String(error.row)) || {};
    const fieldLabel = error.fieldLabel || fieldLabelFor(error.field);
    const key = [error.row, fieldLabel, error.message].join("|");
    if (seen.has(key)) return;
    seen.add(key);
    matrix.push([
      error.row,
      error.name || info.name || "",
      error.sku || info.sku || "",
      fieldLabel,
      error.message || "",
      error.suggested || ROW_ERROR_SUGGESTIONS[error.field] || "",
    ]);
  });
  return matrix;
};

// Error report me ab row ke saath product name, SKU, field, readable error aur
// suggested correction jata hai taake non-technical store owner ko samajh aaye.
const writeErrorReport = async (job, validation) => {
  const rows = buildErrorReportRows(validation);
  const target = jobFilePath(job, "rowErrors");
  fs.writeFileSync(target, `\uFEFF${toCsv(rows)}`, "utf8");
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

const buildVariantAttributes = (record = {}) => {
  const attributes = {};
  if (!isEmptyValue(record.barcode)) attributes.barcode = String(record.barcode).trim();
  if (record.compare_at_price !== null && record.compare_at_price !== undefined) attributes.compare_at_price = record.compare_at_price;
  if (record.weight !== null && record.weight !== undefined) attributes.weight = record.weight;
  if (!isEmptyValue(record.variant_option1_name)) attributes.option1_name = String(record.variant_option1_name).trim();
  if (!isEmptyValue(record.variant_option1_value)) attributes.option1_value = String(record.variant_option1_value).trim();
  if (!isEmptyValue(record.variant_option2_name)) attributes.option2_name = String(record.variant_option2_name).trim();
  if (!isEmptyValue(record.variant_option2_value)) attributes.option2_value = String(record.variant_option2_value).trim();
  if (!isEmptyValue(record.image_url)) attributes.image_url = String(record.image_url).trim();
  return attributes;
};

const variantDescriptionFor = (record = {}) => {
  if (!isEmptyValue(record.variant_description)) return String(record.variant_description).trim();
  return record.description || "";
};

const processBatch = async (items, stats) => {
  for (const item of items) {
    const record = item.record;
    let createdProductId = null;
    try {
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
        const normalizedStatus = normalizeImportStatus(record.status, "");
        if (normalizedStatus) product.status = normalizedStatus;
        if (record.tax !== undefined) product.tax = record.tax;
        if (Array.isArray(record.tag_names)) product.tag_ids = await resolveTags(record.tag_names);
        product.updatedby = stats.actorId || null;
        await product.save();

        const variant = await Variant.findOne({ product_id: product._id, sku: normalizeSku(record.sku) })
          .collation(SKU_COLLATION);
        if (variant) {
          if (record.variant_title) variant.title = record.variant_title;
          // Sirf tab description chhedo jab file me description columns hon,
          // warna sirf price/stock update karne par purani description clear ho jati.
          if (record.variant_description !== undefined || record.description !== undefined) {
            variant.description = variantDescriptionFor(record);
          }
          if (record.selling_price !== undefined) variant.selling_price = record.selling_price;
          if (record.cost_price !== undefined) variant.cost_price = record.cost_price;
          if (record.quantity !== undefined) variant.quantity = record.quantity;
          const extraAttributes = buildVariantAttributes(record);
          if (Object.keys(extraAttributes).length) {
            variant.attributes = { ...(variant.attributes || {}), ...extraAttributes };
          }
          variant.updatedby = stats.actorId || null;
          await variant.save();
        }
        stats.updated += 1;
      } else {
        const sku = normalizeSku(record.sku);
        const product = await Product.create({
          name: record.name,
          description: record.description || "",
          category_id: record.category_id,
          brand_id: record.brand_id,
          status: normalizeImportStatus(record.status),
          tax: record.tax || 0,
          tag_ids: await resolveTags(record.tag_names),
          createdby: stats.actorId || null,
        });
        createdProductId = product._id;
        await Variant.create({
          product_id: product._id,
          sku: sku,
          title: record.variant_title || record.name,
          description: variantDescriptionFor(record),
          selling_price: record.selling_price || 0,
          cost_price: record.cost_price || 0,
          quantity: record.quantity || 0,
          attributes: buildVariantAttributes(record),
          createdby: stats.actorId || null,
        });
        queueTranslationSync(Product, product._id);
        refreshAsync(product._id);
        stats.created += 1;
      }
    } catch (error) {
      if (createdProductId) {
        try {
          await Product.deleteOne({ _id: createdProductId });
        } catch (cleanupError) {
          log.error({ err: cleanupError, row: item.row, productId: createdProductId }, "[bulkImport] failed to roll back incomplete product");
        }
      }
      stats.failed += 1;
      stats.rowErrors.push(...rowSaveErrors(error, item));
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

  const stats = { created: 0, updated: 0, failed: 0, skipped: 0, actorId: null, rowErrors: [] };
  try {
    const parsed = parseJobFile(job);
    const validation = await validateRows({
      rows: parsed.rows,
      mapping: job.mapping,
      corrections: job.corrections,
    });
    // Missing category/brand sirf final import par banao (preview me nahi),
    // aur ek hi naam ke liye caching se duplicate records na banein.
    const categoryCache = new Map();
    const brandCache = new Map();
    const createMissingReference = async (item, key, model, codeField, fallbackCode) => {
      const record = item.record;
      const idField = key === "category" ? "category_id" : "brand_id";
      const raw = record[key];
      if (record[idField] || isEmptyValue(raw)) return;
      const cacheKey = normalizeReferenceName(raw).toLowerCase();
      const cache = key === "category" ? categoryCache : brandCache;
      if (!cache.has(cacheKey)) {
        cache.set(cacheKey, await ensureReference({ model, codeField, name: raw, fallbackCode, actorId: stats.actorId }));
      }
      const id = cache.get(cacheKey);
      if (id) record[idField] = id;
      else {
        item.rowErrors.push({
          row: item.row,
          field: key,
          fieldLabel: fieldLabelFor(key),
          kind: "invalid",
          message: `${fieldLabelFor(key)} could not be created automatically.`,
          suggested: "Try the import again, or add it manually and retry.",
          name: record.name || "",
          sku: record.sku || "",
        });
      }
    };
    for (const item of validation.rows) {
      await createMissingReference(item, "category", Category, "category_code", "CAT");
      await createMissingReference(item, "brand", Brand, "brand_code", "BRAND");
    }

    const finalRows = validation.rows;
    const importableRows = finalRows.filter((item) => item.rowErrors.length === 0);
    const allErrors = finalRows.flatMap((item) => item.rowErrors);
    job.totalRows = finalRows.length;
    job.validRows = importableRows.length;
    job.invalidRows = finalRows.length - importableRows.length;

    for (let index = 0; index < importableRows.length; index += BATCH_SIZE) {
      const batchRows = importableRows.slice(index, index + BATCH_SIZE);
      await processBatch(batchRows, stats);
      job.progress = Math.round(((index + BATCH_SIZE) / Math.max(importableRows.length, 1)) * 100);
      await job.save();
    }
    job.skippedCount = job.invalidRows;
    job.failedCount = stats.failed;
    job.successCount = stats.created;
    job.updatedCount = stats.updated;
    const storedErrors = [
      ...allErrors.map((error) => ({ ...error, status: "skipped" })),
      ...stats.rowErrors,
    ].map((error) => ({
      row: Number(error.row) || 0,
      name: error.name || "",
      sku: error.sku || "",
      field: error.field || "import",
      fieldLabel: error.fieldLabel || fieldLabelFor(error.field),
      errorType: error.errorType || errorTypeFor(error),
      kind: error.kind || "import",
      code: String(error.code || ""),
      message: error.message || "The row could not be imported.",
      suggested: error.suggested || ROW_ERROR_SUGGESTIONS[error.field] || "Review this row and try again.",
      status: error.status === "failed" ? "failed" : "skipped",
    }));
    const countsByType = new Map();
    storedErrors.forEach((error) => countsByType.set(error.errorType, (countsByType.get(error.errorType) || 0) + 1));
    job.rowErrors = storedErrors.slice(0, MAX_ERRORS);
    job.rowErrorCount = storedErrors.length;
    job.errorSummary = [...countsByType].map(([type, count]) => ({ type, count }));
    if (storedErrors.length) await writeErrorReport(job, { rows: finalRows, rowErrors: storedErrors });
    job.corrections = {};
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
    ? await Variant.find({ product_id: { $in: productIds }, is_deleted: { $ne: true } }).select("product_id sku title selling_price cost_price quantity").lean()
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
        case "variant_title": row[column] = variant.title || ""; break;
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
    writeExportFile(job, rows, columns, job.format);
    job.totalRows = rows.length;
    job.successCount = rows.length;
    job.status = rows.length ? "completed" : "completed_with_errors";
    job.message = rows.length ? "" : "No products matched the selected filters.";
    job.completedAt = new Date();
    job.progress = 100;
    job.filters = {};
    job.columns = [];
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

const TEMPLATE_COLUMNS = [
  { label: "Product name *", key: "name" },
  { label: "Category *", key: "category" },
  { label: "Brand *", key: "brand" },
  { label: "Description", key: "description" },
  { label: "SKU *", key: "sku" },
  { label: "Variant name *", key: "variant_title" },
  { label: "Variant description", key: "variant_description" },
  { label: "Price *", key: "selling_price" },
  { label: "Stock *", key: "quantity" },
];

const buildTemplate = (format = "csv") => {
  const headers = TEMPLATE_COLUMNS.map(({ label }) => format === "xlsx"
    ? label.replace(/\s*\*/g, "").replace(/\bname\b/g, "Name").replace(/\bdescription\b/g, "Description")
    : label);
  if (format === "xlsx") {
    const sheet = XLSX.utils.aoa_to_sheet([headers]);
    sheet["!cols"] = headers.map((header) => ({ wch: Math.max(12, String(header).length + 2) }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Products");
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  }
  return Buffer.from(`\uFEFF${headers.map(csvCell).join(",")}`, "utf8");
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
  buildErrorReportRows,
  processImportJob,
  processExportJob,
  buildTemplate,
  buildLookups,
  fieldLabelFor,
};

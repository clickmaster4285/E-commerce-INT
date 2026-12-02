const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { runWithStore } = require("../utils/tenantContext");
const Category = require("../models/Category");
const Brand = require("../models/Brand");
const Product = require("../models/Product");
const Variant = require("../models/Variant");
const BulkImportJob = require("../models/BulkImportJob");
const BulkImportError = require("../models/BulkImportError");
const queue = require("../jobs/queue");

process.env.LIBRETRANSLATE_URL = process.env.LIBRETRANSLATE_URL || "http://127.0.0.1:5001";
process.env.LIBRETRANSLATE_API_KEY = process.env.LIBRETRANSLATE_API_KEY || "";
process.env.TRANSLATE_TIMEOUT_MS = process.env.TRANSLATE_TIMEOUT_MS || "5000";
process.env.TRANSLATE_MAX_RETRIES = process.env.TRANSLATE_MAX_RETRIES || "1";
process.env.TRANSLATE_BATCH_SIZE = process.env.TRANSLATE_BATCH_SIZE || "20";
process.env.TRANSLATE_RETRY_BASE_DELAY_MS = process.env.TRANSLATE_RETRY_BASE_DELAY_MS || "100";
process.env.TRANSLATE_SOURCE_LANG = process.env.TRANSLATE_SOURCE_LANG || "en";
process.env.TRANSLATE_TARGET_LOCALES = process.env.TRANSLATE_TARGET_LOCALES || "ur,ar";

const libreTranslate = require("../utils/libreTranslate");
const service = require("../services/bulkImportService");
const bulkProductController = require("../controllers/bulkProductController");

const callController = (handler, req) => new Promise((resolve, reject) => {
  handler(req, { status: () => ({ json: resolve }) }, reject);
});

let mongod = null;
let connected = false;

test.before(async () => {
  try {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { serverSelectionTimeoutMS: 10000 });
    connected = true;
  } catch (err) {
    console.warn("MongoMemoryServer unavailable:", err.message);
  }
});

test.after(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.disconnect().catch(() => {});
  if (mongod) await mongod.stop().catch(() => {});
});

test("autoDetectMapping maps common spreadsheet headers to schema fields", () => {
  const mapping = service.autoDetectMapping([
    "Product Name", "SKU", "Price", "Stock", "Category", "Brand", "Description", "Status",
  ]);
  assert.equal(mapping["Product Name"], "name");
  assert.equal(mapping.SKU, "sku");
  assert.equal(mapping.Price, "selling_price");
  assert.equal(mapping.Stock, "quantity");
  assert.equal(mapping.Category, "category");
  assert.equal(mapping.Brand, "brand");
  assert.equal(mapping.Description, "description");
  assert.equal(mapping.Status, "status");
});

test("autoDetectMapping handles alternative headers and synonyms", () => {
  const mapping = service.autoDetectMapping([
    "Title", "Sale Price", "Inventory", "Product Description", "Product SKU", "Category Name", "Brand Name",
  ]);
  assert.equal(mapping.Title, "name");
  assert.equal(mapping["Sale Price"], "selling_price");
  assert.equal(mapping.Inventory, "quantity");
  assert.equal(mapping["Product Description"], "description");
  assert.equal(mapping["Product SKU"], "sku");
  assert.equal(mapping["Category Name"], "category");
  assert.equal(mapping["Brand Name"], "brand");
});

test("autoDetectMapping is case-insensitive and ignores spaces/underscores/hyphens", () => {
  const mapping = service.autoDetectMapping([
    "  PRODUCT_NAME  ", "sale-price", "STOCK QUANTITY", "  product_description ", "BRAND-ID",
  ]);
  assert.equal(mapping.PRODUCT_NAME, "name");
  assert.equal(mapping["sale-price"], "selling_price");
  assert.equal(mapping["STOCK QUANTITY"], "quantity");
  assert.equal(mapping.product_description, "description");
  assert.equal(mapping["BRAND-ID"], "brand");
});

test("analyzeColumnMapping reports unknown columns and missing required fields", () => {
  const analysis = service.analyzeColumnMapping([
    "Product Name", "Price", "Color", "Warranty", "Notes",
  ]);
  assert.equal(analysis.mapping["Product Name"], "name");
  assert.equal(analysis.mapping.Price, "selling_price");
  assert.deepEqual(analysis.unmatchedColumns, ["Color", "Warranty", "Notes"]);
  assert.deepEqual(
    analysis.missingRequiredFields.map((field) => field.key),
    ["category", "brand", "sku", "variant_title", "quantity"]
  );
});

test("analyzeColumnMapping never maps two source columns to the same target", () => {
  const analysis = service.analyzeColumnMapping(["Price", "Sale Price", "Stock", "Inventory"]);
  assert.equal(analysis.mapping.Price, "selling_price");
  assert.equal("Sale Price" in analysis.mapping, false);
  assert.equal(analysis.mapping.Stock, "quantity");
  assert.equal("Inventory" in analysis.mapping, false);
  assert.deepEqual(
    analysis.duplicateColumns.map((item) => [item.column, item.target, item.mappedFrom]),
    [["Sale Price", "selling_price", "Price"], ["Inventory", "quantity", "Stock"]]
  );
});

test("analyzeMapping validates a supplied mapping without dropping warnings", () => {
  const analysis = service.analyzeMapping(["Product Name", "Price", "Unknown"], {
    "Product Name": "name",
    Price: "selling_price",
    Unknown: "not_a_field",
  });
  assert.equal(analysis.mapping["Product Name"], "name");
  assert.deepEqual(analysis.unmatchedColumns, ["Unknown"]);
  assert.ok(analysis.missingRequiredFields.some((field) => field.key === "sku"));
});


test("parseUploadedFile reads CSV content into headers and rows", () => {
  const rows = [
    ["Product Name", "SKU", "Price", "Stock"],
    ["Test Product", "SKU-1", "120.50", "5"],
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Products");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
  const parsed = service.parseUploadedFile(buffer, "products.csv");
  assert.deepEqual(parsed.headers.slice(0, 4), ["Product Name", "SKU", "Price", "Stock"]);
  assert.equal(parsed.rows[0].SKU, "SKU-1");
  assert.equal(parsed.rows[0]["Product Name"], "Test Product");
});

test("parseUploadedFile reads XLSX content", () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ Name: "A", SKU: "S1", Price: 10, Stock: 2 }]),
    "Products"
  );
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const parsed = service.parseUploadedFile(buffer, "products.xlsx");
  assert.equal(parsed.rows[0].SKU, "S1");
  assert.equal(parsed.rows[0].Name, "A");
});

test("buildTemplate returns only the fixed header row", () => {
  const expected = [
    "#", "Product name *", "Category *", "Brand *", "Description",
    "SKU *", "Variant name *", "Variant description", "Price *", "Stock *",
  ];
  const csv = service.buildTemplate("csv").toString("utf8").replace(/^\uFEFF/, "");
  const csvRows = csv.split(/\r?\n/);
  assert.equal(csvRows.length, 1);
  assert.deepEqual(csvRows[0].split(","), expected);

  const workbook = XLSX.read(service.buildTemplate("xlsx"), { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  assert.deepEqual(matrix, [expected]);

  const mapping = service.autoDetectMapping(expected);
  assert.equal(mapping["Product name *"], "name");
  assert.equal(mapping["Category *"], "category");
  assert.equal(mapping["Brand *"], "brand");
  assert.equal(mapping["SKU *"], "sku");
  assert.equal(mapping["Variant name *"], "variant_title");
  assert.equal(mapping["Variant description"], "variant_description");
  assert.equal(mapping["Price *"], "selling_price");
  assert.equal(mapping["Stock *"], "quantity");
  assert.equal(mapping["#"], undefined);
});

test("csvCell prevents formula injection and escapes quotes", () => {
  assert.equal(service.csvCell("=SUM(A1:A2)", "0"), "'=SUM(A1:A2)");
  assert.equal(service.csvCell("@cmd", "0"), "'@cmd");
  assert.equal(service.csvCell('he said "hi"', "0"), '"he said ""hi"""');
});

test("FIELD_DEFINITIONS only exposes schema-backed import targets", () => {
  const keys = service.FIELD_DEFINITIONS.map((field) => field.key);
  for (const key of ["name", "description", "category", "brand", "status", "tax", "sku", "selling_price", "quantity"]) {
    assert.ok(keys.includes(key), `missing ${key}`);
  }
  assert.equal(keys.includes("price"), false);
  assert.equal(keys.includes("stock"), false);
});

test("validateRows (preview path) does not create products", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [{ "Product Name": "Test", SKU: "S1", "Variant Title": "Default", Price: "10", Stock: "2", Category: "Cat", Brand: "Brand" }];
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));
  const validation = await runWithStore(storeId, () => service.validateRows({ rows, mapping }));

  assert.equal(validation.summary.validRows, 1);
  assert.equal(await runWithStore(storeId, async () => Product.countDocuments({})), 0);
  assert.equal(await runWithStore(storeId, async () => Variant.countDocuments({})), 0);
});

test("processImportJob imports valid rows and marks the job completed", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [
    ["Product Name", "SKU", "Variant Title", "Price", "Stock", "Category", "Brand"],
    ["Imported Product", "SKU-IMP-1", "Default", "25.5", "4", "Cat", "Brand"],
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Products");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
  const mapping = service.autoDetectMapping(rows[0]);

  const job = await runWithStore(storeId, async () => BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode: "create_update",
    fileName: "import.csv",
    format: "csv",
    mapping,
  }));
  service.storeUploadedFile(job, buffer);
  await job.save();

  const result = await runWithStore(storeId, () => service.processImportJob(job._id));
  assert.equal(result.status, "completed");
  assert.equal(result.successCount, 1);

  const product = await runWithStore(storeId, async () => Product.findOne({ name: "Imported Product" }).lean());
  assert.ok(product);
  const variant = await runWithStore(storeId, async () => Variant.findOne({ sku: "SKU-IMP-1" }).lean());
  assert.equal(variant.selling_price, 25.5);
  assert.equal(variant.quantity, 4);

  fs.rmSync(path.dirname(job.originalPath), { recursive: true, force: true });
});

test("validateRows flags missing values and invalid numbers, and marks new references", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [{ "Product Name": "", SKU: "", "Variant Title": "", Price: "abc", Stock: "1.5", Category: "Nope", Brand: "Nope" }];
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));
  const validation = await runWithStore(storeId, () => service.validateRows({ rows, mapping }));
  const fields = validation.rows[0].rowErrors.map((error) => error.field);
  for (const field of ["name", "sku", "variant_title", "selling_price", "quantity"]) {
    assert.ok(fields.includes(field), `expected error for ${field}`);
  }
  // Category/brand name mile nahi to error nahi — import par auto-create honge.
  assert.deepEqual(validation.rows[0].autoCreate, { category: "Nope", brand: "Nope" });
  assert.equal(validation.summary.autoCreateCategories, 1);
  assert.equal(validation.summary.autoCreateBrands, 1);
  assert.equal(validation.summary.validRows, 0);
  assert.equal(validation.summary.totalErrors, validation.rows[0].rowErrors.length);
  assert.equal(validation.summary.correctedRows, 0);
  const priceError = validation.rows[0].rowErrors.find((error) => error.field === "selling_price");
  assert.equal(priceError.kind, "invalid");
  assert.equal(priceError.fieldLabel, "Price");
  assert.ok(priceError.suggested);
});

test("validateRows distinguishes missing column, empty cell and invalid value", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const base = { "Product Name": "A", SKU: "A-1", "Variant Title": "Default", Stock: "1", Category: "Cat", Brand: "Brand" };
  const missingPrice = await runWithStore(storeId, () => service.validateRows({
    rows: [base],
    mapping: service.autoDetectMapping(Object.keys(base)),
  }));
  const missingError = missingPrice.rows[0].rowErrors.find((error) => error.field === "selling_price");
  assert.equal(missingError.kind, "missing_column");

  const emptyRow = { ...base, Price: "" };
  const emptyPrice = await runWithStore(storeId, () => service.validateRows({
    rows: [emptyRow],
    mapping: service.autoDetectMapping(Object.keys(emptyRow)),
  }));
  const emptyError = emptyPrice.rows[0].rowErrors.find((error) => error.field === "selling_price");
  assert.equal(emptyError.kind, "empty");

  const invalidRow = { ...base, Price: "not-a-number" };
  const invalidPrice = await runWithStore(storeId, () => service.validateRows({
    rows: [invalidRow],
    mapping: service.autoDetectMapping(Object.keys(invalidRow)),
  }));
  const invalidError = invalidPrice.rows[0].rowErrors.find((error) => error.field === "selling_price");
  assert.equal(invalidError.kind, "invalid");
});

test("validateRows applies inline corrections, clears errors and marks corrected", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [{ "Product Name": "Corrected", SKU: "COR-1", "Variant Title": "Default", Price: "10", Stock: "2", Category: "Nope", Brand: "Brand" }];
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));
  const validation = await runWithStore(storeId, () => service.validateRows({
    rows,
    mapping,
    corrections: { "2": { category: "Cat" } },
  }));

  assert.equal(validation.summary.invalidRows, 0);
  assert.equal(validation.summary.validRows, 1);
  assert.equal(validation.summary.correctedRows, 1);
  assert.equal(validation.rows[0].corrected, true);
  assert.deepEqual(validation.rows[0].correctedFields, ["category"]);
  assert.equal(validation.rows[0].rawValues.category, "Cat");
  assert.ok(validation.rows[0].record.category_id);
});

test("validateRows re-checks duplicate SKUs after corrections", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [
    { "Product Name": "A", SKU: "DUP", "Variant Title": "Default", Price: "10", Stock: "1", Category: "Cat", Brand: "Brand" },
    { "Product Name": "B", SKU: "DUP", "Variant Title": "Default", Price: "10", Stock: "1", Category: "Cat", Brand: "Brand" },
  ];
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));

  const before = await runWithStore(storeId, () => service.validateRows({ rows, mapping }));
  assert.equal(before.summary.duplicateRows, 2);
  assert.equal(before.summary.invalidRows, 2);
  assert.ok(before.rows[0].rowErrors.some((error) => error.message.startsWith("Duplicate SKU")));
  assert.ok(before.rows[1].rowErrors.some((error) => error.message.startsWith("Duplicate SKU")));

  const after = await runWithStore(storeId, () => service.validateRows({
    rows,
    mapping,
    corrections: { "3": { sku: "DUP-2" } },
  }));
  assert.equal(after.summary.duplicateRows, 0);
  assert.equal(after.summary.validRows, 2);
  assert.equal(after.summary.correctedRows, 1);
});

test("SKU conflicts require corrections and import only new unique products", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  const seeded = await runWithStore(storeId, async () => {
    const category = await Category.create({ name: "SKU Test Category", category_code: "SKU-CAT" });
    const brand = await Brand.create({ name: "SKU Test Brand", brand_code: "SKU-BRAND" });
    const product = await Product.create({ name: "Original Product", category_id: category._id, brand_id: brand._id });
    await Variant.create({
      product_id: product._id,
      sku: "Sku 1",
      title: "Original Variant",
      cost_price: 5,
      selling_price: 10,
      quantity: 1,
    });
    return { category, brand, product };
  });

  const headers = ["Product Name", "Category", "Brand", "SKU", "Variant Title", "Price", "Stock"];
  const data = [
    ["Updated Existing Product", "SKU Test Category", "SKU Test Brand", "  SKU 1  ", "Updated Variant", "20", "7"],
    ["New Product", "SKU Test Category", "SKU Test Brand", "NEW-1", "Default", "15", "3"],
    ["Duplicate One", "SKU Test Category", "SKU Test Brand", "DUP-1", "Default", "12", "2"],
    ["Duplicate Two", "SKU Test Category", "SKU Test Brand", "dup-1", "Default", "12", "2"],
  ];
  const rows = data.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index]])));
  const mapping = service.autoDetectMapping(headers);
  const existingOnlyRow = Object.fromEntries(headers.map((header) => [header, ""]));
  existingOnlyRow.SKU = "SKU 1";
  const hydratedPreview = await runWithStore(storeId, () => service.validateRows({
    rows: [existingOnlyRow],
    mapping,
  }));
  assert.equal(hydratedPreview.summary.validRows, 0);
  assert.equal(hydratedPreview.rows[0].displayNumber, 1);
  assert.equal(hydratedPreview.rows[0].record.name, "");
  assert.equal(hydratedPreview.rows[0].existing, true);
  assert.equal(hydratedPreview.rows[0].existingProductName, "Original Product");
  assert.equal(hydratedPreview.rows[0].existingSku, "Sku 1");
  assert.ok(hydratedPreview.rows[0].rowErrors.some((error) =>
    error.field === "sku" && error.message === "This SKU already exists in your database. Please change the SKU to import this as a new product."
  ));

  const preview = await runWithStore(storeId, () => service.validateRows({ rows, mapping }));
  assert.equal(preview.summary.validRows, 1);
  assert.equal(preview.summary.invalidRows, 3);
  assert.equal(preview.summary.existingProducts, 1);
  assert.equal(preview.summary.readyToImport, 1);
  assert.equal(preview.rows[0].action, "conflict");
  assert.equal(preview.rows[0].existingProductName, "Original Product");
  assert.equal(preview.rows[0].existingSku, "Sku 1");
  assert.equal(preview.rows[0].displayNumber, 1);
  assert.equal(preview.rows[0].existingProductId, String(seeded.product._id));
  assert.equal(preview.rows[1].action, "create");
  assert.equal(preview.rows[1].displayNumber, 2);
  assert.equal(preview.rows[2].rowErrors.some((error) => error.field === "sku"), true);
  assert.equal(preview.rows[3].rowErrors.some((error) => error.field === "sku"), true);
  const correctedPreview = await runWithStore(storeId, () => service.validateRows({
    rows,
    mapping,
    corrections: {
      "2": { sku: "SKU-1-CORRECTED" },
      "5": { sku: "DUP-2" },
    },
  }));
  assert.equal(correctedPreview.summary.validRows, 4);
  assert.equal(correctedPreview.summary.existingProducts, 0);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, ...data]), "Products");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const job = await runWithStore(storeId, () => BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode: "create",
    fileName: "sku-consistency.xlsx",
    format: "xlsx",
    mapping,
    corrections: {
      "2": { sku: "SKU-1-CORRECTED" },
      "5": { sku: "DUP-2" },
    },
  }));
  const sourcePath = service.storeUploadedFile(job, buffer);
  await job.save();

  try {
    const result = await runWithStore(storeId, () => service.processImportJob(job._id));
    await queue.whenIdle();
    assert.equal(result.status, "completed");
    assert.equal(result.successCount, 4);
    assert.equal(result.updatedCount, 0);
    assert.equal(result.skippedCount, 0);
    assert.equal(result.rowErrors.length, 0);

    const originalProduct = await runWithStore(storeId, async () => await Product.findById(seeded.product._id).lean());
    assert.equal(originalProduct.name, "Original Product");
    const updatedVariant = await runWithStore(storeId, async () => await Variant.findOne({ sku: "Sku 1" }).lean());
    assert.equal(updatedVariant.title, "Original Variant");
    assert.equal(updatedVariant.selling_price, 10);
    assert.equal(updatedVariant.quantity, 1);
    assert.ok(await runWithStore(storeId, async () => await Variant.findOne({ sku: "SKU-1-CORRECTED" }).lean()));
    assert.ok(await runWithStore(storeId, async () => await Product.findOne({ name: "New Product" }).lean()));
    assert.equal(await runWithStore(storeId, async () => await Product.countDocuments({})), 5);
  } finally {
    fs.rmSync(path.dirname(sourcePath), { recursive: true, force: true });
  }
});

test("processImportJob catches a SKU inserted after the import preview", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  const references = await runWithStore(storeId, async () => ({
    category: await Category.create({ name: "Late SKU Category", category_code: "LATE-CAT" }),
    brand: await Brand.create({ name: "Late SKU Brand", brand_code: "LATE-BRAND" }),
  }));
  const row = {
    "Product Name": "Late Conflict",
    Category: "Late SKU Category",
    Brand: "Late SKU Brand",
    SKU: "LATE-SKU",
    "Variant Title": "Default",
    Price: "12",
    Stock: "2",
  };
  const mapping = service.autoDetectMapping(Object.keys(row));
  const preview = await runWithStore(storeId, () => service.validateRows({ rows: [row], mapping }));
  assert.equal(preview.summary.readyToImport, 1);

  const job = await runWithStore(storeId, async () => BulkImportJob.create({
    operationType: "import",
    status: "pending",
    fileName: "late-sku.csv",
    format: "csv",
    mapping,
  }));
  const sourcePath = service.storeUploadedFile(job, Buffer.from(
    "Product Name,Category,Brand,SKU,Variant Title,Price,Stock\nLate Conflict,Late SKU Category,Late SKU Brand,LATE-SKU,Default,12,2",
  ));
  await job.save();
  await runWithStore(storeId, async () => {
    const product = await Product.create({ name: "Inserted After Preview", category_id: references.category._id, brand_id: references.brand._id });
    await Variant.create({ product_id: product._id, sku: "LATE-SKU", title: "Default", cost_price: 0, selling_price: 12, quantity: 2 });
  });

  try {
    const result = await runWithStore(storeId, () => service.processImportJob(job._id));
    await queue.whenIdle();
    assert.equal(result.status, "completed_with_errors");
    assert.equal(result.successCount, 0);
    assert.equal(result.updatedCount, 0);
    assert.equal(result.skippedCount, 1);
    assert.equal(result.rowErrors[0].field, "sku");
    assert.equal(result.rowErrors[0].message, "This SKU already exists in your database. Please change the SKU to import this as a new product.");
    assert.equal(await runWithStore(storeId, async () => Product.countDocuments({})), 1);
  } finally {
    fs.rmSync(path.dirname(sourcePath), { recursive: true, force: true });
  }
});

test("SKU matching remains scoped to the current store", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeA = new mongoose.Types.ObjectId();
  const storeB = new mongoose.Types.ObjectId();
  await runWithStore(storeA, async () => {
    const category = await Category.create({ name: "Store A Category", category_code: "A-CAT" });
    const brand = await Brand.create({ name: "Store A Brand", brand_code: "A-BRAND" });
    const product = await Product.create({ name: "Store A Product", category_id: category._id, brand_id: brand._id });
    await Variant.create({
      product_id: product._id,
      sku: "SHARED-SKU",
      title: "Default",
      cost_price: 5,
      selling_price: 10,
      quantity: 1,
    });
  });
  await runWithStore(storeB, async () => {
    await Category.create({ name: "Store B Category", category_code: "B-CAT" });
    await Brand.create({ name: "Store B Brand", brand_code: "B-BRAND" });
  });

  const row = {
    "Product Name": "Store B Product",
    Category: "Store B Category",
    Brand: "Store B Brand",
    SKU: "shared-sku",
    "Variant Title": "Default",
    Price: "12",
    Stock: "2",
  };
  const validation = await runWithStore(storeB, () => service.validateRows({
    rows: [row],
    mapping: service.autoDetectMapping(Object.keys(row)),
  }));

  assert.equal(validation.summary.validRows, 1);
  assert.equal(validation.rows[0].existing, false);
  assert.equal(validation.rows[0].action, "create");
});

test("mergeCorrections merges rows and deletes fields set to null", () => {
  const merged = service.mergeCorrections(
    { "2": { category: "Cat" }, "3": { sku: "S3" } },
    { "2": { brand: "Brand" }, "3": { sku: null } }
  );
  assert.deepEqual(merged, { "2": { category: "Cat", brand: "Brand" } });
});

test("validateRows rejects category/brand IDs that belong to another store", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeA = new mongoose.Types.ObjectId();
  const storeB = new mongoose.Types.ObjectId();
  let foreignCategoryId = null;
  await runWithStore(storeA, async () => {
    const category = await Category.create({ name: "Store A Cat", category_code: "A1" });
    foreignCategoryId = String(category._id);
  });
  await runWithStore(storeB, async () => {
    await Brand.create({ name: "Store B Brand", brand_code: "B1" });
  });

  const rows = [{
    "Product Name": "Cross Store", SKU: "CROSS-1", "Variant Title": "Default", Price: "10", Stock: "1",
    Category: foreignCategoryId, Brand: "Store B Brand",
  }];
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));
  const validation = await runWithStore(storeB, () => service.validateRows({ rows, mapping }));
  const fields = validation.rows[0].rowErrors.map((error) => error.field);
  assert.ok(fields.includes("category"));
  assert.ok(!fields.includes("brand"));
});

test("processImportJob imports rows using saved corrections", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [
    ["Product Name", "SKU", "Variant Title", "Price", "Stock", "Category", "Brand"],
    ["Corrected Product", "SKU-COR-1", "Default", "15", "3", "Missing Category", "Brand"],
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Products");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
  const mapping = service.autoDetectMapping(rows[0]);

  const job = await runWithStore(storeId, async () => BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode: "create_update",
    fileName: "corrected.csv",
    format: "csv",
    mapping,
    corrections: { "2": { category: "Cat" } },
  }));
  service.storeUploadedFile(job, buffer);
  await job.save();

  const result = await runWithStore(storeId, () => service.processImportJob(job._id));
  assert.equal(result.status, "completed");
  assert.equal(result.successCount, 1);
  assert.equal(result.correctedRows, 1);

  const product = await runWithStore(storeId, async () => Product.findOne({ name: "Corrected Product" }).lean());
  assert.ok(product);
  const variant = await runWithStore(storeId, async () => Variant.findOne({ sku: "SKU-COR-1" }).lean());
  assert.equal(variant.selling_price, 15);

  fs.rmSync(path.dirname(job.originalPath), { recursive: true, force: true });
});

test("autoDetectMapping recognizes new product and variant columns", () => {
  const mapping = service.autoDetectMapping([
    "Product Name", "SKU", "Product Price", "Compare-at Price", "Cost Price", "Barcode",
    "Variant Description", "Variant Option 1 Name", "Variant Option 1 Value",
    "Variant Option 2 Name", "Variant Option 2 Value", "Weight", "Image URL",
    "Stock", "Category", "Brand",
  ]);
  assert.equal(mapping["Product Name"], "name");
  assert.equal(mapping["Product Price"], "selling_price");
  assert.equal(mapping["Compare-at Price"], "compare_at_price");
  assert.equal(mapping["Cost Price"], "cost_price");
  assert.equal(mapping.Barcode, "barcode");
  assert.equal(mapping["Variant Description"], "variant_description");
  assert.equal(mapping["Variant Option 1 Name"], "variant_option1_name");
  assert.equal(mapping["Variant Option 1 Value"], "variant_option1_value");
  assert.equal(mapping["Variant Option 2 Name"], "variant_option2_name");
  assert.equal(mapping["Variant Option 2 Value"], "variant_option2_value");
  assert.equal(mapping.Weight, "weight");
  assert.equal(mapping["Image URL"], "image_url");
  assert.equal(service.autoDetectMapping(["Price (PKR)"])["Price (PKR)"], "selling_price");
  assert.equal(service.autoDetectMapping(["Selling Price"])["Selling Price"], "selling_price");
});

test("processImportJob auto-creates categories/brands and stores new variant fields", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  const rows = [
    ["Product Name", "SKU", "Variant Title", "Price", "Stock", "Category", "Brand", "Barcode", "Weight", "Compare-at Price", "Variant Description", "Variant Option 1 Name", "Variant Option 1 Value", "Image URL"],
    ["Auto Product", "AUTO-1", "Default", "99", "5", "Fresh Category", "Fresh Brand", "1234567890", "0.4", "129", "Variant desc", "Colour", "Black", "https://example.com/a.jpg"],
    ["Auto Product 2", "AUTO-2", "Second", "50", "2", "Fresh Category", "Fresh Brand", "", "", "", "", "", "", ""],
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Products");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
  const mapping = service.autoDetectMapping(rows[0]);

  const job = await runWithStore(storeId, async () => BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode: "create_update",
    fileName: "auto-create.csv",
    format: "csv",
    mapping,
  }));
  service.storeUploadedFile(job, buffer);
  await job.save();

  const result = await runWithStore(storeId, () => service.processImportJob(job._id));
  assert.equal(result.status, "completed");
  assert.equal(result.successCount, 2);

  const categories = await runWithStore(storeId, async () => Category.find({ name: "Fresh Category" }).lean());
  assert.equal(categories.length, 1);
  const brands = await runWithStore(storeId, async () => Brand.find({ name: "Fresh Brand" }).lean());
  assert.equal(brands.length, 1);

  const product = await runWithStore(storeId, async () => Product.findOne({ name: "Auto Product" }).lean());
  assert.ok(product);
  const variant = await runWithStore(storeId, async () => Variant.findOne({ sku: "AUTO-1" }).lean());
  assert.equal(variant.description, "Variant desc");
  assert.equal(variant.attributes.barcode, "1234567890");
  assert.equal(variant.attributes.weight, 0.4);
  assert.equal(variant.attributes.compare_at_price, 129);
  assert.equal(variant.attributes.option1_name, "Colour");
  assert.equal(variant.attributes.option1_value, "Black");
  assert.equal(variant.attributes.image_url, "https://example.com/a.jpg");

  fs.rmSync(path.dirname(job.originalPath), { recursive: true, force: true });
});

test("processImportJob skips invalid rows and imports the rest (partial import)", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [
    ["Product Name", "SKU", "Variant Title", "Price", "Stock", "Category", "Brand"],
    ["Good Product", "PART-1", "Default", "10", "1", "Cat", "Brand"],
    ["Bad Product", "PART-2", "Default", "not-a-number", "1", "Cat", "Brand"],
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Products");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
  const mapping = service.autoDetectMapping(rows[0]);

  const job = await runWithStore(storeId, async () => BulkImportJob.create({
    operationType: "import",
    status: "pending",
    importMode: "create_update",
    fileName: "partial.csv",
    format: "csv",
    mapping,
  }));
  service.storeUploadedFile(job, buffer);
  await job.save();

  const result = await runWithStore(storeId, () => service.processImportJob(job._id));
  assert.equal(result.status, "completed_with_errors");
  assert.equal(result.successCount, 1);
  assert.equal(result.skippedCount, 1);
  assert.ok(result.totalErrors >= 1);
  assert.ok(await runWithStore(storeId, async () => Product.findOne({ name: "Good Product" }).lean()));
  const savedErrors = await runWithStore(storeId, async () => BulkImportError.find({ jobId: job._id }).lean());
  assert.equal(savedErrors.length, 1);
  assert.equal(savedErrors[0].row, 3);
  assert.equal(savedErrors[0].field, "selling_price");
  assert.equal(savedErrors[0].errorType, "invalid_price");
  assert.equal(savedErrors[0].status, "skipped");
  assert.match(savedErrors[0].message, /non-negative number/);

  fs.rmSync(path.dirname(job.originalPath), { recursive: true, force: true });
});

test("processImportJob imports 10, 100, 500 and 1000 rows with normalized statuses", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const savedTargets = [...libreTranslate.TARGET_LOCALES];
  libreTranslate.TARGET_LOCALES.splice(0, libreTranslate.TARGET_LOCALES.length);
  try {
    for (const count of [10, 100, 500, 1000]) {
      const storeId = new mongoose.Types.ObjectId();
      await runWithStore(storeId, async () => {
        await Category.create({ name: "Cat", category_code: "CAT" });
        await Brand.create({ name: "Brand", brand_code: "BR" });
      });

      const rows = [["Product Name", "SKU", "Variant Title", "Price", "Stock", "Category", "Brand", "Status"]];
      for (let index = 0; index < count; index += 1) {
        const status = index % 3 === 0 ? "Active" : index % 3 === 1 ? "Inactive" : "Draft";
        rows.push([`Bulk Product ${count}-${index}`, `SKU-${count}-${index}`, "Default", "25", "4", "Cat", "Brand", status]);
      }
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Products");
      const buffer = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
      const mapping = service.autoDetectMapping(rows[0]);
      const job = await runWithStore(storeId, async () => BulkImportJob.create({
        operationType: "import",
        status: "pending",
        importMode: "create_update",
        fileName: `bulk-${count}.csv`,
        format: "csv",
        mapping,
      }));
      service.storeUploadedFile(job, buffer);
      await job.save();

      const result = await runWithStore(storeId, () => service.processImportJob(job._id));
      assert.equal(result.status, "completed", `${count} row import status`);
      assert.equal(result.successCount, count, `${count} created count`);
      assert.equal(result.updatedCount, 0, `${count} updated count`);
      assert.equal(result.failedCount, 0, `${count} failed count`);
      assert.equal(result.skippedCount, 0, `${count} skipped count`);
      assert.equal(await runWithStore(storeId, async () => Product.countDocuments({})), count);
      assert.equal(await runWithStore(storeId, async () => Variant.countDocuments({})), count);
      const products = await runWithStore(storeId, async () => Product.find({}).select("status").lean());
      assert.equal(products.filter((product) => product.status === "inactive").length, Math.floor((count + 1) / 3));
      assert.ok(products.every((product) => ["active", "inactive"].includes(product.status)));
      assert.equal(await runWithStore(storeId, async () => BulkImportError.countDocuments({ jobId: job._id })), 0);

      fs.rmSync(path.dirname(job.originalPath), { recursive: true, force: true });
    }
  } finally {
    await queue.whenIdle();
    libreTranslate.TARGET_LOCALES.push(...savedTargets);
  }
});

test("getJobErrors paginates, searches and keeps errors in the job store", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeA = new mongoose.Types.ObjectId();
  const storeB = new mongoose.Types.ObjectId();
  const job = await runWithStore(storeA, async () => BulkImportJob.create({ operationType: "import", status: "completed_with_errors" }));
  await runWithStore(storeA, async () => BulkImportError.insertMany(Array.from({ length: 25 }, (_, index) => ({
    jobId: job._id,
    row: index + 2,
    name: `Wireless Mouse ${index}`,
    sku: `MOUSE-${index}`,
    field: "selling_price",
    fieldLabel: "Price",
    errorType: "invalid_price",
    kind: "invalid",
    message: "Price must be a non-negative number.",
    suggested: "Enter a price, for example 1299.",
    status: "skipped",
  }))));
  await runWithStore(storeB, async () => BulkImportError.create({
    jobId: job._id,
    row: 99,
    name: "Foreign Store Product",
    sku: "FOREIGN-1",
    field: "import",
    fieldLabel: "Import",
    errorType: "database_validation",
    message: "The row could not be saved.",
    status: "failed",
  }));

  const response = await runWithStore(storeA, () => callController(bulkProductController.getJobErrors, {
    params: { id: String(job._id) },
    query: { page: "2", limit: "20", type: "invalid_price", search: "Mouse" },
  }));
  assert.equal(response.pagination.page, 2);
  assert.equal(response.pagination.limit, 20);
  assert.equal(response.pagination.total, 25);
  assert.equal(response.items.length, 5);
  assert.ok(response.items.every((item) => item.name.includes("Wireless Mouse")));
  assert.deepEqual(response.errorSummary, [{ type: "invalid_price", count: 25 }]);

  const legacyRows = [
    ["Product Name", "SKU", "Price", "Stock", "Category", "Brand", "Status"],
    ["Legacy Product", "LEGACY-1", "10", "1", "Cat", "Brand", "Active"],
  ];
  const legacyWorkbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(legacyWorkbook, XLSX.utils.aoa_to_sheet(legacyRows), "Products");
  const legacyJob = await runWithStore(storeA, async () => BulkImportJob.create({
    operationType: "import",
    status: "completed_with_errors",
    fileName: "legacy.csv",
    format: "csv",
    mapping: service.autoDetectMapping(legacyRows[0]),
    totalRows: 1,
    failedCount: 1,
    rowErrors: [{ row: 2, field: "import", fieldLabel: "Import", kind: "import", message: "This row could not be saved.", name: "Legacy Product", sku: "LEGACY-1" }],
  }));
  service.storeUploadedFile(legacyJob, XLSX.write(legacyWorkbook, { type: "buffer", bookType: "csv" }));
  await legacyJob.save();
  const legacyResponse = await runWithStore(storeA, () => callController(bulkProductController.getJobErrors, {
    params: { id: String(legacyJob._id) },
    query: {},
  }));
  assert.equal(legacyResponse.pagination.total, 1);
  assert.equal(legacyResponse.items[0].field, "status");
  assert.equal(legacyResponse.items[0].errorType, "database_validation");
  assert.match(legacyResponse.items[0].message, /Active.*not supported/);
  fs.rmSync(path.dirname(legacyJob.originalPath), { recursive: true, force: true });
});

test("validateRows handles a 1000-row file without dropping rows", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = Array.from({ length: 1000 }, (_, index) => ({
    "Product Name": `Product ${index}`,
    SKU: `BULK-${index}`,
    "Variant Title": "Default",
    Price: "10",
    Stock: "1",
    Category: "Cat",
    Brand: "Brand",
  }));
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));
  const validation = await runWithStore(storeId, () => service.validateRows({ rows, mapping }));
  assert.equal(validation.summary.totalRows, 1000);
  assert.equal(validation.summary.validRows, 1000);
  assert.equal(validation.summary.totalErrors, 0);
});

test("buildErrorReportRows includes row, name, SKU, field and suggestion", async (t) => {
  if (!connected) return t.skip("MongoMemoryServer unavailable");
  const storeId = new mongoose.Types.ObjectId();
  await runWithStore(storeId, async () => {
    await Category.create({ name: "Cat", category_code: "CAT" });
    await Brand.create({ name: "Brand", brand_code: "BR" });
  });

  const rows = [{ "Product Name": "Bad Price", SKU: "BAD-1", "Variant Title": "Default", Price: "abc", Stock: "1", Category: "Cat", Brand: "Brand" }];
  const mapping = service.autoDetectMapping(Object.keys(rows[0]));
  const validation = await runWithStore(storeId, () => service.validateRows({ rows, mapping }));
  const matrix = service.buildErrorReportRows({ rows: validation.rows, rowErrors: validation.rowErrors });
  assert.deepEqual(matrix[0], ["Row", "Product Name", "SKU", "Field", "Error", "Suggested Correction"]);
  const priceRow = matrix.find((row) => row[3] === "Price");
  assert.equal(priceRow[1], "Bad Price");
  assert.equal(priceRow[2], "BAD-1");
  assert.ok(priceRow[4]);
  assert.ok(priceRow[5]);
});



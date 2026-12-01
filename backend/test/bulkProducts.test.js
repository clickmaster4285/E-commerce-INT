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

process.env.LIBRETRANSLATE_URL = process.env.LIBRETRANSLATE_URL || "http://127.0.0.1:5001";
process.env.LIBRETRANSLATE_API_KEY = process.env.LIBRETRANSLATE_API_KEY || "";
process.env.TRANSLATE_TIMEOUT_MS = process.env.TRANSLATE_TIMEOUT_MS || "5000";
process.env.TRANSLATE_MAX_RETRIES = process.env.TRANSLATE_MAX_RETRIES || "1";
process.env.TRANSLATE_BATCH_SIZE = process.env.TRANSLATE_BATCH_SIZE || "20";
process.env.TRANSLATE_RETRY_BASE_DELAY_MS = process.env.TRANSLATE_RETRY_BASE_DELAY_MS || "100";
process.env.TRANSLATE_SOURCE_LANG = process.env.TRANSLATE_SOURCE_LANG || "en";
process.env.TRANSLATE_TARGET_LOCALES = process.env.TRANSLATE_TARGET_LOCALES || "ur,ar";

const service = require("../services/bulkImportService");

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
    ["category", "brand", "sku", "quantity"]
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

test("buildTemplate returns CSV and XLSX buffers containing required columns", () => {
  const csv = service.buildTemplate("csv").toString("utf8");
  const xlsx = service.buildTemplate("xlsx");
  assert.match(csv, /name/);
  assert.match(csv, /sku/);
  assert.match(csv, /selling_price/);
  assert.ok(xlsx.length > 100);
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

  const rows = [{ "Product Name": "Test", SKU: "S1", Price: "10", Stock: "2", Category: "Cat", Brand: "Brand" }];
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
    ["Product Name", "SKU", "Price", "Stock", "Category", "Brand"],
    ["Imported Product", "SKU-IMP-1", "25.5", "4", "Cat", "Brand"],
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

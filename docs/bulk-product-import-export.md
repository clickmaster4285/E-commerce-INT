# Bulk Product Import & Export — Roman Urdu Documentation

Ye documentation admin dashboard ke **Bulk Product Import & Export** feature ke liye hai. Ye existing multi-tenant architecture ko follow karta hai: store Host header se resolve hota hai, har query `storeId` se scope hoti hai, aur admin access existing `a_at` cookie / Bearer token + `X-Auth-Aud: admin` se hota hai.

---

## 1. Nayi banayi gayi files

### Backend
- `backend/models/BulkImportJob.js` — tenant-scoped job/history model. Isme operation type, status, import mode, file references, mapping/filters, inline `corrections`, counters, error samples, preview rows aur audit fields (`createdby`, `created_at`, `updated_at`, `completedAt`) store hote hain.
- `backend/services/bulkImportService.js` — parsing (CSV/XLSX via `xlsx`), header auto-detection, row validation, inline corrections + revalidation, batch import, export generation, template generation, CSV escaping aur error-report writer.
- `backend/controllers/bulkProductController.js` — preview, import, confirm, export, job status, history, downloads aur templates ke saare HTTP handlers.
- `backend/middleware/bulkFileUpload.js` — tenant-safe `tenantMulter` memory upload, extension/MIME validation aur 10 MB limit ke saath.
- `backend/routes/bulkProductRoutes.js` — `/api/products/bulk` par routes, `requireAdmin` + `checkPermission("products")` ke saath.
- `backend/jobs/bulkProducts.js` — existing in-process queue par `bulkImport` aur `bulkExport` workers register karta hai.
- `backend/test/bulkProducts.test.js` — mapping, CSV/XLSX parsing, templates, formula-injection escaping aur schema-backed field list ke unit tests.

### Frontend
- `frontend/src/apis/admin/bulkProductApi.js` — shared `adminHttp` par based API client, blob-download helpers ke saath.
- `frontend/src/app/admin/products/bulk/page.js` — poori 3-tab admin page (Import, Export, History).

---

## 2. Modify ki gayi files

- `backend/package.json` / `backend/package-lock.json` — `xlsx@0.18.5` add kiya.
- `backend/routes/indexRouter.js` — `/products/bulk` ko `/products` se **pehle** mount kiya, taake static bulk paths `/products/:id` me na phas jayein.
- `backend/jobs/index.js` — naye `bulkProducts` workers startup par load hote hain.
- `backend/middleware/productImageMiddleware.js` — `req.files` ko hamesha array banane ka fix is session me pehle ho chuka hai aur tree me maujood hai (single-product create me bina image ke 500 error aata tha: `req.files.map is not a function`). Ye fix naye bulk endpoints ke liye nahi, purane create path ke liye hai.
- `frontend/src/app/admin/products/page.js` — products header me **Bulk Import / Export** button add kiya.
- `frontend/src/i18n/locales/admin/en.json` — saare `admin.bulkProducts.*` strings aur `admin.products.page.bulk` add kiye. English fallback hai; baaki locales baad me translate ho sakte hain.

---

## 3. Libraries

### Reuse ki gayi
- `multer` via `backend/utils/tenantMulter.js` — context-safe uploads.
- `ioredis` / `backend/jobs/queue.js` — existing tenant-aware job queue (BullMQ project se purposely hataaya gaya tha, isliye naya queue system nahi laya gaya).
- Node `fs`, `backend/utils/uploadPaths.js` — store-scoped file storage.
- Frontend: `@tanstack/react-query`, `sonner`, `lucide-react`, `axios`, shared `components/admin/ui` kit (`PageHeader`, `Card`, `Button`, `StatusBadge`, `Table*`, `TableFooter`).
- Blob-download pattern `subscriberApi.exportCsv` se liya gaya.

### Nayi install ki gayi
- `xlsx@0.18.5` (sirf backend) — CSV aur XLSX dono padhne aur likhne ke liye. Pehle koi equivalent library nahi thi; khud se XLSX parser banana unsafe aur adhoora hota.

Frontend me koi nayi package nahi layi gayi: drag-drop, validation display aur downloads existing React/DOM APIs + UI kit se kiye gaye.

---

## 4. Backend APIs

Saare endpoints `/api/products/bulk` ke neeche hain, admin auth aur `products` permission require karte hain.

| Method | Path | Kaam |
|---|---|---|
| GET | `/template?format=csv\|xlsx` | Real schema-backed columns ke saath template download. |
| POST | `/preview` | Multipart file (`file`), optional `mapping`, `matchField`. Parse + auto-map + validate karta hai, uploaded file store karta hai aur pending job id + preview rows + errors deta hai. **Kuch bhi create/update nahi karta.** |
| POST | `/import` | Preview jaisa hi, lekin turant job enqueue kar deta hai (one-step import). |
| POST | `/confirm` | `{ jobId, mapping, matchField }`. Store ki hui same file ko saved corrections ke saath dobara validate karta hai; `validRows > 0` par hi `bulkImport` enqueue karta hai, warna `400 NO_VALID_ROWS`. |
| POST | `/jobs/:id/correct` | `{ corrections: { "<row>": { "<field>": "<value>" } } }`. Corrections ko job ke temp record me merge, source file dobara parse + revalidate, phir updated summary/job/rows DTO deta hai. **Kuch create/update nahi karta.** `null` value field ki correction hata deti hai. |
| GET | `/jobs/:id/rows` | `filter=all\|errors\|valid\|corrected`, `search` (name/SKU/category/brand/row), `sort=row\|status`, `order=asc\|desc`, `page`, `limit` (max 200). Saved corrections ke saath revalidated, paginated rows + summary (`totalErrors`, `correctedRows`, `autoCreate*`) + `missingColumns` detail deta hai. |
| GET | `/jobs/:id` | Job status/progress/result poll karna. |
| GET / POST | `/export` | `format`, `columns`, `filters` (JSON string/object). `bulkExport` enqueue karta hai. |
| GET | `/history` | Paginated job list: `page`, `limit`, `search`, `operationType`, `status`. |
| GET | `/history/:id` | Job detail + error samples. |
| GET | `/history/:id/errors` | Error report CSV download. Report source file ko current corrections ke saath dobara validate karke banayi jati hai; columns: `Row, Product Name, SKU, Field, Error, Suggested Correction`. |
| GET | `/history/:id/file?kind=original\|error\|export` | Retained original file, error report ya exported file download. |

### Import ka behaviour
- Supported formats: CSV aur XLSX; max 10 MB aur 5000 data rows.
- **Column mapping automatic hai.** Upload ke foran baad backend headers normalize karke khud detect karta hai; admin ko koi dropdown ya alag mapping step nahi dikhta. Frontend seedha preview/validation show karta hai.
- Required targets real schema se aate hain: `name`, `category`, `brand`, `sku`, `selling_price`, `quantity`. Product ke `category_id`/`brand_id` aur variant ke `selling_price`/`quantity` mapped values se bhare jate hain.
- **Validation ab char cheezon ko alag karti hai:** missing Excel column (`kind: "missing_column"`), existing column ki empty cell (`"empty"`), invalid cell value (`"invalid"`), duplicate/conflict (`"duplicate"` / `"conflict"`). Har error me `fieldLabel`, `kind`, readable `message`, `suggested` correction aur row ka `name`/`sku` jata hai.
- Validation: khali name, missing SKU, galat price/stock/tax/status, missing category/brand column, file ke andar duplicate SKU, aur existing SKU conflicts. Create + Update rules apply automatically: existing SKU match karta hai to product update ho jata hai, naya SKU banta hai naya product banane ke liye, aur missing SKU par existing product dhundh kar uski SKU reuse kiya jata hai. Non-numeric price/stock (`abc`) ab `NaN` treat hota hai, pehle galti se `0` ban jata tha. `compare_at_price`, `weight` aur `image_url` optional hain lekin present hon to validate hote hain.
- **Category/brand auto-create (import time par):** preview me jo name current store me na mile us par error nahi aata; row valid rehti hai aur `autoCreate` annotation milti hai. Actual Category/Brand record sirf final import par, `processImportJob` ke andar banti hai — preview se catalogue ganda nahi hota. Naam normalize hota hai, case-insensitive match reuse hota hai, aur same job me per-name cache se duplicate records nahi bante. Code base naam se generate hota hai (`CAT-`, `BRAND-` + slug, collision par suffix). Agar create fail ho to row par clear error aata hai aur import baaki valid rows chala jata hai. Sirf 24-hex id-like value jo current store me resolve na ho error deti hai — doosre store ki id auto-create nahi hoti (cross-store write se bachao).
- **Inline error correction:** table compact rehti hai; har row sirf error summary dikhati hai. **Fix Errors** par row inline expand hoti hai aur sirf woh fields dikhte hain jin me error hai (required star, readable message, example/suggestion ke saath). `category`/`brand` text + existing names ki datalist (naya naam bhi type ho sakta hai), `status` select, numeric fields number input, `image_url` URL input. Corrections `BulkImportJob.corrections` me row number (2-based) → field key ke saath store hoti hain (Product/Variant par kabhi nahi). **Save & Validate** backend ko sirf changed rows bhejta hai; backend source file dobara parse karke corrections apply karta hai aur summary/duplicate checks refresh karta hai. Bulk select se category/brand sirf unhi rows par apply hota hai jahan us field ka error ho — valid values overwrite nahi hotin.
- **Naye optional columns:** `barcode`, `compare_at_price`, `weight`, `variant_option1_name`, `variant_option1_value`, `variant_option2_name`, `variant_option2_value` aur `image_url` variant ke existing `attributes` (Mixed) me store hote hain. `variant_description` variant ke `description` me jata hai (na ho to product description fallback). `image_url` ko product `primary_image` me nahi likhte kyunki `refreshAsync` read-model sirf variant `images` se primary image banata hai aur usay overwrite kar deta hai; URL variant attributes me safely retained rehta hai.
- Sirf valid rows process hote hain; invalid rows skip hote hain, error report me rehte hain, aur baaki valid rows import ho jate hain (partial import). Processing 50 rows ke batches me `bulkImport` worker karta hai. Worker bhi `job.corrections` ke saath independently revalidate karta hai. Stock, tags, translation sync aur product summary refresh existing services/helpers se hote hain.
- Job status: `pending → processing → completed | completed_with_errors | failed`, progress percentage aur counters ke saath.

### Automatic mapping rules
- Header matching se pehle value trim hoti hai, lowercase hoti hai, aur spaces/underscores/hyphens ek jaise normalize hote hain (`sale price`, `sale_price`, `sale-price`, `SALE PRICE` sab same).
- Synonyms normalize hone ke baad match hote hain, is liye `Product Description`, `Product SKU`, `Stock Quantity` jaisi headings bhi kaam karti hain.
- Ek target field ke liye sirf **pehla** matching column use hota hai. Baaki same-target columns `duplicateColumns` me report hote hain aur import nahi hote, taake ek column doosre ko ghalti se overwrite na kare.
- Jo columns kisi field se match na hon wo `unmatchedColumns` me wapas aate hain aur preview par alag "unrecognized columns" panel me dikhte hain (ignore hote hain, silently drop nahi hote).
- Agar koi required field detect na ho to `missingRequiredFields` ke saath `missingColumns` meta bhi milta hai (`affectedRows`, `canFixInline`, `autoCreate`). Preview ek warning panel dikhata hai jahan har missing column ke saath bataya jata hai kitni rows par asar hai aur kya woh inline fix ho sakta hai (category/brand auto-create bhi). Admin inline corrections se wo value bhar sakta hai, is liye `/confirm` missing column par hard-block nahi karta; sirf `validRows === 0` par `400 NO_VALID_ROWS` deta hai. One-step `/import` path ab bhi `400 MISSING_REQUIRED_COLUMNS` deta hai kyunki wahan correction step nahi hota.

| Excel column (examples) | Database field |
|---|---|
| Product Name, Title, Product Title, Item Name | `name` |
| Description, Product Description, Details | `description` |
| Category, Category Name, Product Category | `category` |
| Brand, Brand Name, Manufacturer | `brand` |
| SKU, Product SKU, Product Code, Item Code | `sku` |
| Variant Title, Variant, Option | `variant_title` |
| Variant Description | `variant_description` |
| Variant Option 1 Name / Value | `variant_option1_name` / `variant_option1_value` |
| Variant Option 2 Name / Value | `variant_option2_name` / `variant_option2_value` |
| Price, Selling Price, Sale Price, Regular Price, Amount, Product Price, Price (PKR), Selling Price (PKR), Retail Price | `selling_price` |
| Compare-at Price, Compare At Price, Original Price, MRP | `compare_at_price` |
| Cost Price, Purchase Price, Cost, Buying Price, Wholesale Price | `cost_price` |
| Stock, Quantity, Qty, Stock Quantity, Inventory | `quantity` |
| Status, Active | `status` |
| Tax, Tax %, Tax Rate | `tax` |
| Tags, Keywords | `tag_names` |
| Barcode, UPC, EAN, GTIN | `barcode` |
| Weight, Weight (kg) | `weight` |
| Image URL, Image, Image Link, Photo URL | `image_url` |

### Export ka behaviour
- Filters: category, brand, status, stock status, date range, search (name/SKU via `search_text`) aur explicit product IDs.
- Column selection fixed real-field list ke against validate hoti hai.
- CSV (BOM + escaped cells) ya XLSX store ke upload folder me ban jata hai, phir secure download endpoint se milta hai.

---

## 5. Database changes

- Nayi collection `bulkimportjobs` — `BulkImportJob` model, `storeId` `tenantScope` inject karta hai.
- Indexes: `{storeId, created_at:-1, _id:-1}` aur `{storeId, operationType, status}`.
- `BulkImportJob` me naye fields: `corrections` (Mixed, `{ "<row>": { "<field>": "<value>" } }`), `correctedRows` aur `totalErrors` (Number). Ye sirf job ke temp record par rehte hain; Product/Variant documents par nahi likhe jate.
- Product, Variant, Category, Brand ya Tag schemas me koi change nahi. Naye optional import columns Variant ke existing `attributes` (Mixed) me jate hain; `variant_description` Variant ke `description` me. Product/variant writes par bhi `tenantScope` hi `storeId` stamp karta hai. Auto-created Category/Brand bhi isi store ke scope me bante hain (`createdby` job ke actor se).
- Auto-create reference codes unique rakhe jate hain: base slug par collision ho to suffix loop (max 200) chalta hai, phir bhi duplicate-key aaye to retry hota hai. Fail hone par row error report me jati hai, poori job fail nahi hoti.
- Retained files `uploads/stores/<storeId>/bulk-products/<jobId>/` me rehte hain.

---

## 6. Frontend functionality

- 3 tabs: Import Products, Export Products, Import/Export History.
- Import wizard (manual mapping UI hata di gayi hai): upload (drag-drop, browse, replace/remove, template downloads, client-side extension/size check, import mode selection) → automatic column detection + preview/validation → final confirmation → result.
- **Preview dashboard:** four compact cards (Total Products, Valid Products, Needs Fix, Updated Products). One green ready message appears when there are no product errors; otherwise a short attention message points admins to highlighted fields. Missing, unrecognized, duplicate, and auto-create notices appear only when applicable and keep their details concise.
- **Compact rows table:** checkbox, row number, product name, SKU, category/brand (`New` badge), error summary, status, **Fix Errors / Collapse**. Search is labeled for product name or SKU; filters are Needs Fix, Valid, and All. Sorting and page-size controls are omitted from the UI; server-side pagination remains at its existing default page size.
- **Fix Errors** row ko inline expand karta hai aur sirf error wale fields ka editor dikhata hai: required star, readable error, suggested/example value, category/brand ke liye store names ki datalist (naya naam bhi allowed), status select, numeric/URL inputs. Unsaved count rows ke upar dikhta hai.
- **Save & Validate** sirf changed rows backend ko bhejta hai; success par summary + duplicate checks refresh, expanded editor collapse, draft clear, aur row status `Needs Fix → Corrected/Valid`.
- Bulk toolbar: selected rows par category/brand apply (sirf jab us field ka error ho), selection clear. Invalid rows skip hoti hain aur partial import hota hai.
- **Preview confirmation summary:** compact counts for New Products, Products to Update, and Invalid Products. Start Import keeps the existing saved-valid-rows and pending-correction requirements; when blocked, the reason remains visible.
- Export form: filters, column checkboxes, CSV/XLSX selection, export job polling aur secure file download; empty result par message.
- History: search/filter wali paginated table, status badges, detail dialog, original/error/export downloads.
- Har action existing TanStack Query pattern se `["products"]` cache invalidate karta hai; errors `toUserMessage` + sonner toast se dikhte hain.
- Responsive layout existing theme tokens + admin UI kit se; koi decorative image nahi.

---

## 7. Security

- Authentication: `requireAdmin`; authorization: `checkPermission("products")`.
- Tenant isolation: har query/write `resolveStore → runWithStore` ke andar; `tenantScope` `storeId` filter/stamp karta hai. Background workers bhi `jobs/queue.js` se tenant context restore karte hain.
- Import jobs tenant-scoped `findById` se load hote hain — doosra store kisi bhi job ko preview/confirm/poll/download nahi kar sakta.
- File downloads me check hota hai ke resolved path job ke apne store-scoped folder ke andar hai.
- Upload validation: extension + MIME whitelist, 10 MB limit, row limit, arbitrary file paths reject.
- CSV formula injection se bachao: `=`, `+`, `-`, `@`, tab ya CR se shuru hone wale cells ke aage apostrophe lag jata hai.
- Worker me frontend se independently dobara validation hoti hai.
- Error responses `AppError` / central error handler se aate hain; 5xx me internal details leak nahi hote.

---

## 8. Kiye gaye tests (is change ke doran)

- `node --test test/bulkProducts.test.js` (backend) → **25 tests pass**:
  - standard headers auto-map;
  - alternative/synonym headers (`Title`, `Sale Price`, `Inventory`, `Product Description`, `Product SKU`);
  - naye product/variant columns auto-map (`Product Price`, `Compare-at Price`, `Barcode`, `Weight`, `Image URL`, `Variant Description`, `Variant Option ...`);
  - case + space/underscore/hyphen normalization;
  - unknown columns report;
  - missing required fields report + missing column / empty cell / invalid value ki alag classification;
  - duplicate target columns ignored + reported;
  - supplied mapping validation warnings;
  - CSV/XLSX parsing, template, formula-injection escaping;
  - preview/validation path Product/Variant create nahi karta (MongoMemoryServer ke saath verify);
  - `processImportJob` valid row import karke job ko `completed` karta hai (MongoMemoryServer ke saath verify);
  - missing name/SKU/category/brand + invalid price/stock → `totalErrors` count;
  - category/brand na milne par preview me autoCreate annotation, aur import par store-scoped auto-create + naya variant field storage;
  - inline correction error clear karke `correctedRows`/`correctedFields` set karta hai;
  - corrections ke baad duplicate-SKU check dobara chalta hai;
  - `mergeCorrections` merge + `null` delete behaviour;
  - doosre store ka category id reject hota hai (cross-store reference, auto-create nahi);
  - `processImportJob` saved corrections ke saath row import karta hai;
  - invalid rows skip ho kar baaki valid rows import hoti hain (partial import);
  - 1000-row file validate hoti hai aur koi row drop nahi hoti;
  - `buildErrorReportRows` me Row / Product Name / SKU / Field / Error / Suggested Correction columns aate hain.
- `npm run lint` (frontend) → 0 errors. Bulk page par koi warning nahi; 3 pre-existing warnings `ProductEditorPage.js` me hain (is feature se nahi).
- `npm run build` (frontend) → successful; `/admin/products/bulk` route build hota hai.
- Documentation ke mutabiq purane live smoke test ke results history me hain; is session me unhe dobara run nahi kiya gaya.

---

## 9. Poori button-by-button workflow (Roman Urdu)

### 9.1 Entry point

| Screen | Button | Kis kaam ke liye | Agla step / kya hota hai |
|---|---|---|---|
| `/admin/products` | **Bulk Import / Export** | Bulk page par jana | `router.push("/admin/products/bulk")` → 3 tabs wali page khulti hai. Products list ka data nahi badalta. |
| Bulk page | **Import Products** tab | CSV/XLSX se product import | Import wizard step 1 (Upload File) dikhta hai. |
| Bulk page | **Export Products** tab | Products ko file me nikalna | Export filter form dikhta hai. |
| Bulk page | **Import/Export History** tab | Purane jobs dekhna | History table API se load hoti hai. |

Har tab `role="tab"` + `aria-selected` rakhta hai; active tab blue (`bg-accent`) hota hai.

### 9.2 Import wizard — Step 1: Upload File

| Control | Kis kaam ke liye | Agla step / behaviour |
|---|---|---|
| Drag-drop box | File yahan chhodna (`onDrop`) | Client extension (`.csv`/`.xlsx`) aur size (≤10 MB) check. Pass → file select, step 1 par hi. Fail → upar red message. |
| **Browse File** (label + hidden input) | File chooser kholna | Same validation, phir file card dikhta hai. |
| **Replace File** | Nayi file lana | Hidden chooser khulta hai; nayi file dobara validate hoti hai, purana preview/job reset. |
| Trash icon (**Remove File**) | File hataana | `file = null`, preview/job/error clear, step 1 par wapas. |
| **Download CSV Template** | Sample CSV | `GET /api/products/bulk/template?format=csv` → `product-import-template.csv` download. DB change nahi. |
| **Download Excel Template** | Sample XLSX | `GET .../template?format=xlsx` → `product-import-template.xlsx`. |
| **Next** | Automatic detection + preview | `POST /api/products/bulk/preview` (multipart file + `matchField`). Backend parse + auto-map + validate karta hai, **job create karta hai par import nahi karta**. Response: `jobId`, `headers`, `mapping`, `unmatchedColumns`, `duplicateColumns`, `missingRequiredFields`, `missingColumns`, `autoCreateSummary`, summary, 50 preview rows → Step 2. File na ho ya error ho to button disabled / toast. |

**Backend me kya hota hai:** `bulkFileUpload` → `parseUploadedFile` (xlsx) → `analyzeColumnMapping` (normalize + synonyms + duplicate/unmatched report) → tenant-scoped `Category`/`Brand` lookup → `validateRows` → `BulkImportJob.create({status:"pending"})` → uploaded buffer store-scoped folder me save → response.

### 9.3 Import wizard — Step 2: Automatic Preview & Validation

| Control | Kis kaam ke liye | Agla step / behaviour |
|---|---|---|
| Validation notices | Missing, unrecognized, or duplicate columns; auto-created categories/brands | Only applicable notices show concise field details and outcomes; row-level errors remain in the table and editor. |
| Summary cards | Total Products, Valid Products, Needs Fix, Updated Products | Four counts summarize file rows and existing products scheduled for update. Total Errors and Corrected Products cards are omitted to avoid redundant counts. |
| Status message | Ready state or product issues | One green “All products are ready to import.” message when there are no errors; otherwise a short attention message directs admins to highlighted row fields. |
| **Filter buttons** (Needs Fix / Valid / All) | Rows narrow karna | Server-side `filter` param; page 1 par reset. |
| Search box | Product name or SKU search | Server-side `search` param; existing broader match behavior remains unchanged. |
| Compact rows table | Har row ka overview | Checkbox, row #, name, SKU, category/brand (+ `New` badge), 2-line error summary, status, **Fix Errors**. |
| **Fix Errors** | Row ke errors theek karna | Row inline expand hoti hai; sirf error wale fields editable: category/brand text + datalist, status select, numeric/URL inputs, message + suggestion. Row badge `Needs Fix → Unsaved → Corrected/Valid`. |
| Checkbox + bulk category/brand | Kai rows ek saath fix karna | Sirf selected rows par apply, aur sirf jahan us field ka error hai; valid values overwrite nahi hotin. |
| **Save & Validate** | Draft corrections persist karna; shown only when edits need saving | `POST /jobs/:id/correct` `{corrections}` → merge + revalidate + updated summary. Kuch import nahi hota. Success par editor collapse + draft clear. |
| **Download Error Report** | Errors CSV; shown only while errors exist | `GET /api/products/bulk/history/:jobId/errors` → CSV blob (`Row, Product Name, SKU, Field, Error, Suggested Correction`), formula-injection escape. |
| Table footer | Pagination | `GET /jobs/:id/rows?page=&limit=`; total rows count. |
| Compact confirmation summary | Final review before importing | New Products, Products to Update, and Invalid Products; total and valid counts remain in the cards above. |
| **Back** | Upload | Step 1; file/mode safe rehte hain. |
| **Start Import** | Import shuru | Sirf tab enabled jab saved `validRows > 0`, koi unsaved draft na ho aur fetch na chal raha ho; warna reason text. `POST /api/products/bulk/confirm` `{jobId, matchField}` → `202` → Step 3. Worker saved corrections ke saath job ko `processing` karta hai. |

### 9.4 Import wizard — Step 3: Processing

Yahan extra button nahi hota — confirmation Step 2 ke **Start Import** par ho chuki hai.

| Element | Kya dikhta hai | Kya ho raha hai |
|---|---|---|
| Summary + mode | Final review | `bulkImport` worker stored file ko saved corrections ke saath dobara parse + validate karta hai (frontend par bharosa nahi), 50 rows ke batches me Product + Variant create/update karta hai. Invalid rows skip hoti hain. |
| Progress bar | 0–100% | Frontend har 1.5s me `GET /jobs/:id` poll karta hai; `progress` update hota hai. |
| Spinner + status | `pending`/`processing` | Job complete hote hi `["products"]` cache invalidate aur Step 4. |

### 9.5 Import wizard — Step 4: Import Result

| Button | Kis kaam ke liye | Agla step / behaviour |
|---|---|---|
| Counters (Total/Imported/Updated/Failed/Skipped) | Result summary | Job document se. |
| **Download Failed Rows** | Failed/skipped rows | `GET /history/:jobId/errors` → CSV. |
| **View Import Details** | Step 2 preview dobara | Sirf UI navigation. |
| **Import Another File** | Naya import | Poori state reset, step 1. |

### 9.6 Export tab

| Control | Kis kaam ke liye | Agla step / behaviour |
|---|---|---|
| **Category** / **Brand** select | Scope filter | Existing option queries se options. |
| **Product Status** | active/inactive | Query me `status`. |
| **Stock Status** | In/Out of Stock | Query me `in_stock: true/false`. |
| **Date From / To** | `created_at` range | ISO range. |
| **Search name or SKU** | `search_text` regex | Case-insensitive. |
| **Selected Product IDs** | Specific products | Comma-separated IDs → `_id: {$in:[...]}`. |
| **Columns to export** checkboxes | Kaunse columns jayein | Valid columns hi bheje jate hain, kam se kam ek zaroori. |
| **Export format** | CSV ya XLSX | `format` param. |
| **Export Products** | Job banana | `GET /products/bulk/export?format&columns&filters` → `202 {jobId}` → worker file banata hai → status badge + **Download Export File** button aa jate hain. |
| **Download Export File** | File save | `GET /history/:jobId/file?kind=export` → blob. Empty result par message, button nahi. |

### 9.7 History tab

| Control | Kis kaam ke liye | Agla step / behaviour |
|---|---|---|
| Search box | File name search | Query badalti hai → `GET /history?search=...`. |
| Operation select | Import/Export filter | `operationType` param. |
| Status select | Status filter | `status` param. |
| **Refresh** icon | Data dobara lana | `query.refetch()`. |
| Table rows | Job summary | File, type, mode, counts, status badge, date. |
| **View Details** (file icon) | Detail modal | Counter cards + error lines. |
| **Error Report** (download icon) | Error CSV | `GET /history/:id/errors`. |
| **Original File** (upload icon) | Source file | `GET /history/:id/file?kind=original` — sirf tab dikhe jab file ho. |
| **Exported File** (spreadsheet icon) | Export output | `GET /history/:id/file?kind=export`. |
| Pagination **Previous / Next** | Page badalna | `page` state → query dobara. |
| Modal **X** | Modal band | Detail clear. |

### 9.8 Error / loading states

- Har mutation/error par `toUserMessage` se sonner toast.
- Loading me spinner; disabled buttons double clicks rokhte hain.
- Backend validation fail → `400/404/409` safe message ke saath; 5xx me internal details leak nahi.

### Automatic SKU handling

Ye behavior bulk import ke damdaar `create_update` mode me apply hota hai. Baki do modes (create_only, update_only) apne existing rules follow karte hain.

#### SKU resolution flow (har row ke liye):

1. **SKU present in uploaded file** → existing validation rules apply:
   - Duplicate SKUs within the file flagged as `"duplicate"` error
   - SKU lookup karta hai database me (existingMap) → agar already exist karta hai → action = "update", warna "create"
   - Import mode checks (create_only / update_only) enforce banaye gaye rules

2. **SKU missing from uploaded file** → naya behavior:

   a. **Product match attempt** — backend product name (case-insensitive exact match) search karta hai current store me. Agar existing product mil jata hai jo already kisi SKU ke saath ho, to us SKU ko return kar deta hai aur naya generate nahi karta. Is se admin ko manually SKU enter nahi karna padta.

   b. **No match found** → naya unique SKU auto-generate karta hai:
      - Pehle `getNextSku()` (counter-based sequence) generate karta hai
      - Usay Variant collection me check karta hai ke koi existing variant us SKU use kar raha ho (store-scoped)
      - Fir usay current import job ke andar duplicate check karta hai (same job me do rows same SKU na payen)
      - Duplicate mile to naya candidate generate karta hai (max 200 attempts)
      - Fallback: `sku_<timestamp%10000>` agar poora attempt fail ho jaye

   c. **Import mode interaction**:
      - **Create + Update** (default): naya product banta hai uss auto-generated SKU ke saath
      - **Create Only**: har naye product ko uss generated SKU milta hai (kyunki hum create kar rahe hain)
- **Missing SKU** → pehle existing product dhundh kar uski SKU reuse kiya jata hai; agar match nahi ho to unique auto-generated SKU ban jata hai

  3. **Tenant isolation** — har uniqueness check current store ke hisab se ki jati hai (Host header se resolve). Doosre store ke SKUs compare nahi kiye jaate bawaal ke tenantScope filter lagaya gaya ho.

4. **Frontend cues** — jab kisi row ka SKU auto-generated ho:
   - Preview table me SKU ke side me **NEW** badge dikhta hai
   - Inline correction panel SKU ko read-only dikhata hai "Auto-generated: …"
   - Admin ko manually enter nahi karna, kyunki system already check kar chuka ho aur unique bana chuka ho

5. **Koi "missing SKU" error nahi** — kyunki system proactively database check karta hai aur agar match mile to existing SKU reuse karta hai; agar nahi mile to auto-generate karta hai. Sirf tab error tabta jab name bhi ho na ho (to koi product match nahi ho sakta).

---
## 10. Limitations / notes

---

## 10. Limitations / notes

- In-process queue (`jobs/queue.js`) memory-based hai; backend restart par jobs nahi bachti. Project ne BullMQ purposely hataaya tha. Agar durable jobs chahiye to same handlers persistent queue se register karne honge.
- Preview me max 50 sample rows job document me rehti hain; `/jobs/:id/rows` full file ko on-demand revalidate karke paginate karta hai. Har rows/correct call source file ko dobara parse + validate karta hai (frontend par bharosa nahi), is liye 5,000-row file par repeated calls thodi CPU lete hain.
- Corrections `BulkImportJob` ke temp record me rehti hain; Product/Variant documents par kabhi nahi. `null` bhejne se us field ki correction hat jati hai.
- Category aur brand name/code/`_id` se match hote hain, lekin sirf **current store** ke. Na mile to **import time par** usi store me auto-create ho jate hain (naam normalized, case-insensitive dedupe, unique code). Preview auto-create nahi karta, is liye cancel karne se catalogue ganda nahi hota. 24-hex id-like value jo resolve na ho reject hoti hai — accidental auto-create se bachao aur doosre store ka id reject rehta hai.
- `image_url` Variant `attributes` me retain hota hai, Product ke `primary_image` me nahi, kyunki `refreshAsync` product primary image sirf variant `images` se banata hai aur import ke baad usay overwrite kar deta. Agar uploaded image file chahiye to existing single-product image flow use karein.
- Auto-create reference codes slug + suffix loop (max 200) se unique banaye jate hain; bohat zyada same-naam rows par code suffix barh sakta hai. Create fail ho to us row par error aata hai, baaki job chalti rehti hai.
- Excel me sirf pehla worksheet pada jata hai.
- Manual column mapping UI jaan boojh kar hata di gayi hai. Agar header synonym list me na ho to woh column import nahi hoga; preview warning dikhti hai. Required field missing ho to inline correction se bhar sakte hain. Naya synonym `FIELD_DEFINITIONS` me add karna hoga.
- Ek target field ke liye pehla matching column jeetta hai; duplicate columns warning ke saath ignore hote hain.
- Preview sirf 50 sample rows job document me rakhta hai; dashboard counters poori file se aate hain. Har rows/correct call source file dobara parse karta hai, is liye 5,000-row file par repeated saves CPU lete hain.
- Baaki admin locale files me naye `admin.bulkProducts.*` keys abhi English fallback karte hain.


### Status default behavior
- If the Excel/CSV **Status** column is missing, or the cell is empty/null, the product status defaults to **active**.
- If the provided value is ctive or inactive (case-insensitive) it is preserved.
- Any other value is silently replaced with **active** � no validation error is raised.
- This behaviour applies to both product **creation** and **updates**: during updates the existing product status is kept unchanged unless a valid ctive/inactive is supplied.

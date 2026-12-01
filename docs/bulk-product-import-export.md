# Bulk Product Import & Export — Roman Urdu Documentation

Ye documentation admin dashboard ke **Bulk Product Import & Export** feature ke liye hai. Ye existing multi-tenant architecture ko follow karta hai: store Host header se resolve hota hai, har query `storeId` se scope hoti hai, aur admin access existing `a_at` cookie / Bearer token + `X-Auth-Aud: admin` se hota hai.

---

## 1. Nayi banayi gayi files

### Backend
- `backend/models/BulkImportJob.js` — tenant-scoped job/history model. Isme operation type, status, import mode, file references, mapping/filters, counters, error samples, preview rows aur audit fields (`createdby`, `created_at`, `updated_at`, `completedAt`) store hote hain.
- `backend/services/bulkImportService.js` — parsing (CSV/XLSX via `xlsx`), header auto-detection, row validation, batch import, export generation, template generation, CSV escaping aur error-report writer.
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
| POST | `/preview` | Multipart file (`file`), optional `mapping`, `importMode`, `matchField`. Parse + auto-map + validate karta hai, uploaded file store karta hai aur pending job id + preview rows + errors deta hai. **Kuch bhi create/update nahi karta.** |
| POST | `/import` | Preview jaisa hi, lekin turant job enqueue kar deta hai (one-step import). |
| POST | `/confirm` | `{ jobId, mapping, importMode, matchField }`. Store ki hui same file par settings dobara validate karke `bulkImport` enqueue karta hai. |
| GET | `/jobs/:id` | Job status/progress/result poll karna. |
| GET / POST | `/export` | `format`, `columns`, `filters` (JSON string/object). `bulkExport` enqueue karta hai. |
| GET | `/history` | Paginated job list: `page`, `limit`, `search`, `operationType`, `status`. |
| GET | `/history/:id` | Job detail + error samples. |
| GET | `/history/:id/errors` | Error report CSV download (na ho to generate kar deta hai). |
| GET | `/history/:id/file?kind=original\|error\|export` | Retained original file, error report ya exported file download. |

### Import ka behaviour
- Supported formats: CSV aur XLSX; max 10 MB aur 5000 data rows.
- **Column mapping automatic hai.** Upload ke foran baad backend headers normalize karke khud detect karta hai; admin ko koi dropdown ya alag mapping step nahi dikhta. Frontend seedha preview/validation show karta hai.
- Required targets real schema se aate hain: `name`, `category`, `brand`, `sku`, `selling_price`, `quantity`. Product ke `category_id`/`brand_id` aur variant ke `selling_price`/`quantity` mapped values se bhare jate hain.
- Validation: khali name, missing SKU, galat price/stock/tax/status, missing category/brand, file ke andar duplicate SKU, aur existing SKU conflicts. Import modes create-only / update-only / create+update rules enforce karte hain.
- Sirf valid rows process hote hain; processing 50 rows ke batches me `bulkImport` worker karta hai. Stock, tags, translation sync aur product summary refresh existing services/helpers se hote hain.
- Job status: `pending → processing → completed | completed_with_errors | failed`, progress percentage aur counters ke saath.

### Automatic mapping rules
- Header matching se pehle value trim hoti hai, lowercase hoti hai, aur spaces/underscores/hyphens ek jaise normalize hote hain (`sale price`, `sale_price`, `sale-price`, `SALE PRICE` sab same).
- Synonyms normalize hone ke baad match hote hain, is liye `Product Description`, `Product SKU`, `Stock Quantity` jaisi headings bhi kaam karti hain.
- Ek target field ke liye sirf **pehla** matching column use hota hai. Baaki same-target columns `duplicateColumns` me report hote hain aur import nahi hote, taake ek column doosre ko ghalti se overwrite na kare.
- Jo columns kisi field se match na hon wo `unmatchedColumns` me wapas aate hain aur preview par warning ke saath dikhte hain (ignore hote hain, silently drop nahi hote).
- Agar koi required field detect na ho to `missingRequiredFields` return hota hai, frontend confirm button block kar deta hai, aur `/confirm` endpoint bhi `400 MISSING_REQUIRED_COLUMNS` deta hai.

| Excel column (examples) | Database field |
|---|---|
| Product Name, Title, Product Title, Item Name | `name` |
| Description, Product Description, Details | `description` |
| Category, Category Name, Product Category | `category` |
| Brand, Brand Name, Manufacturer | `brand` |
| SKU, Product SKU, Product Code, Item Code | `sku` |
| Variant Title, Variant, Option | `variant_title` |
| Price, Selling Price, Sale Price, Regular Price, Amount | `selling_price` |
| Cost Price, Purchase Price, Cost | `cost_price` |
| Stock, Quantity, Qty, Stock Quantity, Inventory | `quantity` |
| Status, Active | `status` |
| Tax, Tax %, Tax Rate | `tax` |
| Tags, Keywords | `tag_names` |

### Export ka behaviour
- Filters: category, brand, status, stock status, date range, search (name/SKU via `search_text`) aur explicit product IDs.
- Column selection fixed real-field list ke against validate hoti hai.
- CSV (BOM + escaped cells) ya XLSX store ke upload folder me ban jata hai, phir secure download endpoint se milta hai.

---

## 5. Database changes

- Nayi collection `bulkimportjobs` — `BulkImportJob` model, `storeId` `tenantScope` inject karta hai.
- Indexes: `{storeId, created_at:-1, _id:-1}` aur `{storeId, operationType, status}`.
- Product, Variant, Category, Brand ya Tag schemas me koi change nahi. Product/variant writes par bhi `tenantScope` hi `storeId` stamp karta hai.
- Retained files `uploads/stores/<storeId>/bulk-products/<jobId>/` me rehte hain.

---

## 6. Frontend functionality

- 3 tabs: Import Products, Export Products, Import/Export History.
- Import wizard (manual mapping UI hata di gayi hai): upload (drag-drop, browse, replace/remove, template downloads, client-side extension/size check, import mode selection) → automatic column detection + preview/validation (detected columns, unmatched-column warnings, duplicate-column warnings, missing-required alert, summary cards, row errors, error-report download, preview table) → confirmation/progress → result (counters, failed-row/error downloads, details, "import another file").
- Confirm button tab tak disabled rehta hai jab tak koi required field missing ho ya valid rows na hon; backend `/confirm` bhi missing required columns par 400 deta hai.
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

- `node --test test/bulkProducts.test.js` (backend) → **13 tests pass**:
  - standard headers auto-map;
  - alternative/synonym headers (`Title`, `Sale Price`, `Inventory`, `Product Description`, `Product SKU`);
  - case + space/underscore/hyphen normalization;
  - unknown columns report;
  - missing required fields report;
  - duplicate target columns ignored + reported;
  - supplied mapping validation warnings;
  - CSV/XLSX parsing, template, formula-injection escaping;
  - preview/validation path Product/Variant create nahi karta (MongoMemoryServer ke saath verify);
  - `processImportJob` valid row import karke job ko `completed` karta hai (MongoMemoryServer ke saath verify).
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
| **Create Only / Update Only / Create + Update** | Import mode | Upload step par hi select hota hai. Existing SKU rules wahi rehte hain. |
| **Next** | Automatic detection + preview | `POST /api/products/bulk/preview` (multipart file + `importMode`). Backend parse + auto-map + validate karta hai, **job create karta hai par import nahi karta**. Response: `jobId`, `headers`, `mapping`, `unmatchedColumns`, `duplicateColumns`, `missingRequiredFields`, summary, 50 preview rows → Step 2. File na ho ya error ho to button disabled / toast. |

**Backend me kya hota hai:** `bulkFileUpload` → `parseUploadedFile` (xlsx) → `analyzeColumnMapping` (normalize + synonyms + duplicate/unmatched report) → tenant-scoped `Category`/`Brand` lookup → `validateRows` → `BulkImportJob.create({status:"pending"})` → uploaded buffer store-scoped folder me save → response.

### 9.3 Import wizard — Step 2: Automatic Preview & Validation

| Control | Kis kaam ke liye | Agla step / behaviour |
|---|---|---|
| Detected columns | Auto-mapping dikhata hai | Har mapped header → database field. Koi dropdown nahi. |
| Missing required alert | `name/category/brand/sku/selling_price/quantity` me se jo detect na ho | Red alert + hint; confirm button disabled, `/confirm` bhi 400 deta hai. |
| Unrecognized columns warning | Jo columns match nahi hue | List dikhti hai; wo import nahi hote, silently drop nahi hote. |
| Duplicate columns warning | Ek hi target par do columns | Pehla match import hota hai, baaki ignore + report. |
| Summary cards (Total/Valid/Invalid/New/To Update/Duplicates) | Count ek nazar me | Backend summary se. |
| Error list | Row-level errors | `#row · field: message`. |
| **Download Error Report** | Errors CSV | `GET /api/products/bulk/history/:jobId/errors` → CSV blob (`Row, Field, Message`), formula-injection escape. |
| Preview table | Pehle 30 rows | Mapped fields ke columns, har row ka `create`/`update` ya pehli error badge. |
| **Back** | Upload | Step 1; file/mode safe rehte hain. |
| **Start Import** | Import shuru | Sirf tab enabled jab required fields mapped hon aur valid rows > 0. `POST /api/products/bulk/confirm` `{jobId, importMode, matchField}` → `202` → Step 3. Worker job ko `processing` karta hai. |

### 9.4 Import wizard — Step 3: Processing

Yahan extra button nahi hota — confirmation Step 2 ke **Start Import** par ho chuki hai.

| Element | Kya dikhta hai | Kya ho raha hai |
|---|---|---|
| Summary + mode | Final review | `bulkImport` worker stored file ko dobara parse + validate karta hai (frontend par bharosa nahi), 50 rows ke batches me Product + Variant create/update karta hai. |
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

---

## 10. Limitations / notes

- In-process queue (`jobs/queue.js`) memory-based hai; backend restart par jobs nahi bachti. Project ne BullMQ purposely hataaya tha. Agar durable jobs chahiye to same handlers persistent queue se register karne honge.
- Preview me max 50 sample rows job document me rehti hain; errors 500 tak cap aur error report file me.
- Category aur brand name/code se match hote hain; na ho to row reject hoti hai (galati se catalogue pollution se bachao).
- Excel me sirf pehla worksheet pada jata hai.
- Manual column mapping UI jaan boojh kar hata di gayi hai. Agar header synonym list me na ho to woh column import nahi hoga; preview warning dikhti hai, aur zaroori field ho to confirm block ho jata hai. Naya synonym `FIELD_DEFINITIONS` me add karna hoga.
- Ek target field ke liye pehla matching column jeetta hai; duplicate columns warning ke saath ignore hote hain.
- Baaki admin locale files me naye `admin.bulkProducts.*` keys abhi English fallback karte hain.

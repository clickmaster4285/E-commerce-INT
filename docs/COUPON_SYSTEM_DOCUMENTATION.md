# Coupon System Documentation

This document describes the coupon system currently implemented in ClickMaster. Coupons are separate from automatic Discounts, Deals, loyalty points, and referrals. The existing automatic discount and deal engines continue to calculate product prices; a customer may apply one coupon code to a checkout.

## 1. Architecture

Each coupon belongs to one store. `Coupon` and `CouponUsage` use the existing `tenantScope` plugin. HTTP requests get their store from the trusted host/store middleware. The API does not accept a client supplied `storeId` as an authorization value. Coupon configuration and all redemption queries therefore run inside the current store's tenant context.

`Coupon` stores the rule. `CouponUsage` records each order redemption and any reversal. `Order.coupon` is an immutable checkout snapshot containing the applied coupon's identifier, code, display name, type, and actual discount. Editing or archiving a coupon later does not rewrite existing order snapshots.

Customer identity is the authenticated store `User` ID. The existing CRM `Customer` link remains unchanged; the coupon usage record references `User`, which is the same identity used by checkout and `Order.user_id`.

The checkout validation endpoint loads products and variants from the current store and runs the same `priceCheckout` rules as final order placement. It also computes shipping from backend shipping rules. The browser sends the coupon code and cart identifiers, never a trusted discount amount. Final order placement rechecks the coupon and reserves usage inside the order transaction.

```mermaid
flowchart LR
  Store[Store] --> Coupon[Coupon configuration]
  Coupon --> Usage[CouponUsage redemption ledger]
  User[Store User] --> Usage
  Usage --> Order[Order]
  Coupon --> Order
  Order --> Snapshot[Historical coupon snapshot]
```

### Data relationship

- One store owns many coupons and usage records.
- One coupon can have many usage records.
- A usage record belongs to one coupon, one customer User, and one order.
- An order keeps its own pricing snapshot so coupon changes do not affect order history.
- Super Admin coupon management is not included in this phase.

## 2. File structure

| File | Role in the workflow |
| --- | --- |
| `backend/models/Coupon.js` | Tenant scoped coupon configuration, validations, and store/code indexes. |
| `backend/models/CouponUsage.js` | Tenant scoped redemption ledger, reversal status, and unique order redemption constraint. |
| `backend/services/couponService.js` | Coupon eligibility, minimum order checks, per-customer checks, discount calculation, and idempotent reversal. |
| `backend/controllers/couponController.js` | Admin CRUD, target options, analytics/history, storefront availability, and server-side validation/preview. |
| `backend/routes/couponRoutes.js` | Coupon routes and admin/customer permission guards. |
| `backend/routes/indexRouter.js` | Mounts the coupon router at `/api/coupons`. |
| `backend/models/Order.js` | Stores coupon snapshot and minor-unit coupon discount on orders. |
| `backend/services/orderService.js` | Revalidates coupon at final checkout, atomically reserves its usage, saves the snapshot, and computes the total. |
| `backend/controllers/orderController.js` | Includes coupon data in customer order DTOs and reverses redemptions after failure, cancellation, refund, or deletion of a pending order. Product changes are blocked on coupon orders to prevent retaining a discount for a different cart. |
| `frontend/src/apis/admin/couponApi.js` | Admin API client. |
| `frontend/src/apis/user/couponApi.js` | Storefront validation and public coupon API client. |
| `frontend/src/app/admin/coupons/page.js` | Admin dashboard, coupon form, status actions, details, and redemption history. |
| `frontend/src/lib/adminModules.js` | Adds Coupons under Sales & Marketing, guarded by the existing `discounts` permission. |
| `frontend/src/app/(user)/checkout/page.js` | Apply/remove coupon control, live checkout total, and coupon code in final order request. |
| `frontend/src/app/(user)/orders/[id]/page.js` | Shows the saved coupon code and discount from the order snapshot. |
| `backend/test/couponService.test.js` | Unit tests for discount calculation and targeting. |
| `backend/test/coupons.test.js` | API and transaction integration tests for tenant isolation, limits, lifecycle, and order snapshots. |

No dependencies or database schema outside the coupon/order additions were changed.

## 3. Database fields and indexes

### Coupon

| Field | Meaning |
| --- | --- |
| `storeId` | Required owning store. Stamped by tenant middleware/plugin, never accepted from the browser for access control. |
| `code` | Required, normalized uppercase store-local code; 3–40 letters, digits, `_` or `-`. |
| `name`, `description` | Admin display name and optional description. |
| `type` | `percentage`, `fixed`, `free_shipping`, or `buy_x_get_y`. |
| `value` | Percentage (1–100) or fixed currency amount. Free shipping and Buy X Get Y use zero here. |
| `maxDiscountAmount` | Optional cap for percentage coupons. |
| `minOrderAmount` | Minimum server-priced merchandise subtotal. |
| `buyQuantity`, `getQuantity` | Positive integers for Buy X Get Y coupons. |
| `applyTo` | `all`, `products`, or `categories`. |
| `productIds`, `categoryIds`, `brandIds` | Store owned targeting IDs. Backend checks ownership when saved and checks eligibility at checkout. |
| `startDate`, `endDate` | Required active window. End must be later than start. |
| `usageLimit` | Optional total successful/pending redemption cap. Empty means unlimited. |
| `perCustomerLimit` | Maximum active redemptions per authenticated User; defaults to 1. |
| `visibility` | `public` or `private`. Public codes can appear in the storefront availability API. |
| `isActive`, `isArchived` | Activation and soft-archive flags. Archived coupons are not editable or redeemable. |
| `usageCount` | Atomic count of unreversed usages. Incremented with the order transaction and decremented on reversal. |
| `configVersion` | Incremented by admin edits/status/archive changes, so order placement can reject a coupon whose configuration changed after preview. Usage increments do not change it. |
| `createdBy`, `updatedBy` | Admin Employee audit references. |
| `createdAt`, `updatedAt` | Mongoose timestamps. |

Indexes declared by the schema:

- Unique `{ storeId: 1, code: 1 }`: the same code can exist in different stores but once per store.
- `{ storeId: 1, isActive: 1, isArchived: 1, startDate: 1, endDate: 1 }`: active/storefront lookups.
- `{ storeId: 1, createdAt: -1 }`: recent admin lists.

### CouponUsage

| Field | Meaning |
| --- | --- |
| `storeId` | Required owning store. |
| `coupon_id`, `order_id`, `user_id` | Coupon, order, and customer identity references. |
| `code` | Code as used at order placement. |
| `discount_amount`, `discount_amount_minor` | Actual saved discount in display currency and integer minor units. |
| `status` | `redeemed` or `reversed`. |
| `reversedAt`, `reversalReason` | Audit details for releasing a use. |
| `createdAt`, `updatedAt` | Mongoose timestamps. |

Indexes:

- Unique `{ storeId: 1, coupon_id: 1, order_id: 1 }`: an order can consume a coupon only once.
- `{ storeId: 1, coupon_id: 1, status: 1, createdAt: -1 }`: history/analytics queries.
- `{ storeId: 1, user_id: 1, coupon_id: 1, status: 1 }`: per-customer usage checks.

### Order changes

`Order.coupon` stores `coupon_id`, `code`, `name`, `type`, `discount`, and `discount_minor`. `Order.coupon_discount_minor` stores the coupon amount in integer minor units. These fields are a snapshot and remain available after a coupon is edited or archived. The order total is calculated server-side as merchandise subtotal + shipping + tax − loyalty discount − coupon discount, floored at zero.

Example snapshot:

```json
{
  "coupon": {
    "coupon_id": "665000000000000000000001",
    "code": "SAVE10",
    "name": "Ten percent",
    "type": "percentage",
    "discount": 80,
    "discount_minor": 8000
  },
  "coupon_discount_minor": 8000
}
```

## 4. Backend API

All URLs below are relative to the existing API prefix, normally `/api`.

| Method and endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /coupons` | Store admin + `discounts` permission | Create coupon. |
| `GET /coupons` | Store admin + `discounts` permission | Search/filter/paginate and return dashboard stats. |
| `GET /coupons/:id` | Store admin + `discounts` permission | Read coupon details. |
| `PATCH /coupons/:id` | Store admin + `discounts` permission | Update configuration with merged-field validation. |
| `PATCH /coupons/:id/status` | Store admin + `discounts` permission | Activate/deactivate using `{ "isActive": true }`. |
| `DELETE /coupons/:id` | Store admin + `discounts` permission | Soft archive; history stays intact. |
| `GET /coupons/:id/redemptions` | Store admin + `discounts` permission | Latest 200 redemption/reversal rows, with customer and order labels. |
| `GET /coupons/analytics` | Store admin + `discounts` permission | Redemption and discount totals grouped by coupon. |
| `GET /coupons/options/targets?type=products\|categories\|brands` | Store admin + `discounts` permission | Store scoped target picker options. |
| `POST /coupons/validate` | Authenticated store customer | Validate and preview a coupon against server-priced cart lines. |
| `GET /coupons/storefront/available` | Public tenant request | Return only public, active, in-date coupons for the current store. |

Create/update accepts fields such as:

```json
{
  "code": "SAVE10",
  "name": "Ten percent off",
  "type": "percentage",
  "value": 10,
  "maxDiscountAmount": 80,
  "minOrderAmount": 500,
  "startDate": "2026-12-01T00:00:00.000Z",
  "endDate": "2027-01-01T00:00:00.000Z",
  "usageLimit": 100,
  "perCustomerLimit": 1,
  "visibility": "public",
  "isActive": true,
  "applyTo": "all"
}
```

The storefront validate body contains a coupon code and cart identifiers/quantities (plus the shipping method). Product prices, automatic discounts, deal/bundle prices, shipping fees, and discount values are recalculated from store data. Any submitted `storeId`, discount amount,is ignored for authorization/pricing. The final existing `POST /orders` body includes `coupon_code`; final order placement repeats validation and never trusts the preview.

Successful validation returns coupon identity, discount, subtotal, shipping, tax, and estimated total. Errors use HTTP 400 with useful codes such as `COUPON_INVALID`, `COUPON_INACTIVE`, `COUPON_MIN_ORDER`, `COUPON_NOT_APPLICABLE`, `COUPON_CUSTOMER_LIMIT`, `COUPON_USAGE_LIMIT`, and `COUPON_NO_DISCOUNT`. Duplicate store-local codes return 409 `COUPON_CODE_EXISTS`.

## 5. Discount rules

- **Percentage:** applies to the eligible server-priced merchandise subtotal; an optional `maxDiscountAmount` caps it.
- **Fixed:** subtracts no more than the eligible merchandise subtotal.
- **Free shipping:** subtracts the shipping quote for the chosen method. It is rejected if shipping is already zero or the target does not match.
- **Buy X Get Y:** every complete `buyQuantity + getQuantity` group earns `getQuantity` free eligible items. The cheapest eligible units are discounted first.
- **Product/category/brand targeting:** only matching cart lines contribute to the discount. The cart must have at least one eligible line.
- **Minimum order:** compared against backend-priced merchandise subtotal.
- **One coupon per order:** the checkout has one code field. It cannot stack multiple coupon codes. Existing automatic product discounts/deals remain part of the existing pricing calculation.
- **Loyalty:** remains a separate system. When both are used, the server limits loyalty redemption against the item subtotal after non-shipping coupon savings so the combined amount cannot exceed that basis.
 or shipping amount 
## 6. Customer and order workflow

1. The customer enters a code in checkout and presses Apply.
2. The frontend submits code, product/variant IDs, quantities, and the selected shipping method.
3. The coupon controller reloads each current-store product and variant, and uses `priceCheckout` to reproduce current automatic discount, deal, and bundle prices.
4. Backend shipping rules determine shipping. `couponService` checks the active dates, target, minimum amount, total cap, and this customer's remaining uses, then calculates the discount.
5. Checkout shows the result. The customer can remove it without creating an order or reserving usage.
6. On placement, `orderService` repeats the same pricing and coupon validation. Inside the existing MongoDB transaction it conditionally increments `Coupon.usageCount`, creates one `CouponUsage`, creates the order snapshot, reserves stock, and writes the order/payment records. If any transaction step fails, all changes roll back.
7. The order detail page displays the code and captured discount from the saved snapshot.

```mermaid
sequenceDiagram
  participant Customer
  participant Checkout
  participant API as Coupon API
  participant DB as Store database
  Customer->>Checkout: Enter coupon code
  Checkout->>API: POST /coupons/validate (code + cart IDs)
  API->>DB: Load store coupon/products/variants/rules
  API-->>Checkout: Actual eligible discount and quote
  Customer->>Checkout: Place order
  Checkout->>API: POST /orders (coupon_code)
  API->>DB: Reprice and revalidate inside transaction
  API->>DB: Increment usage + create ledger + create order
  API-->>Customer: Order with coupon snapshot
```

Invalid, expired, inactive, under-minimum, ineligible, already-used, or capped codes return a clear error and do not create an order or consume usage.

## 7. Usage lifecycle and concurrency

At order creation a usage is recorded as `redeemed`; it counts against customer and total limits while the payment/order is pending. A conditional atomic coupon update enforces `usageLimit`. Every checkout transaction writes the same coupon document, so concurrent attempts contend on that document; MongoDB transaction retries and the conditional limit check permit only the remaining uses. The unique store/coupon/order index prevents duplicate usage records for one order.

The reversal policy is:

- Payment becomes `failed`: mark the usage reversed and decrement `usageCount` once.
- Order becomes `cancelled`: reverse usage once; repeated cancellation cannot decrement twice.
- Payment becomes `refunded`: reverse usage once, including if the order was previously cancelled or refunded.
- A customer deletes a pending order: reverse usage once.
- Successful payment/delivery retains usage.

The usage row remains as audit history with `status: "reversed"`; it is never deleted. An order containing a coupon cannot have its product lines edited while pending. The customer can cancel and place a new order so eligibility and the discount are recalculated for the new cart. Address-only edits remain available.

The backend requires the project's existing MongoDB replica-set transaction support for order placement. This coupon work does not add a standalone MongoDB fallback.

## 8. Admin and storefront frontend

The new page is `/admin/coupons`, in the Sales & Marketing sidebar. It uses the existing admin page layout, variables, button styles, spacing, and summary cards. It provides total/active/redemption/discount stats, search and status filters, the coupon table, a create/edit form, detail view, activation toggle, soft archive, and redemption history. Product/category/brand target lists are loaded by a coupon-specific admin endpoint that uses the existing discounts permission.

Checkout has one coupon input with Apply and Remove states. Changing cart lines or shipping method invalidates the applied preview. The server receives the code, not a discount amount. The final order uses the same existing order endpoint. The order detail page reads the immutable order snapshot.

## 9. Security and tenant isolation

- `requireAdmin` and `checkPermission("discounts")` guard every admin route.
- `requireUser` guards coupon validation. Customers cannot create or edit coupon records.
- The request's trusted store context scopes Coupon, CouponUsage, Product, Category, Variant, Discount, Deal, and shipping queries.
- Coupon and usage records have required `storeId` fields; the tenant plugin stamps and scopes them.
- Store-local code uniqueness uses a compound index. Another store can use the same code.
- Preview and final pricing use database values. Browser discount, product price, and shipping inputs are not authoritative.
- Coupon total use is atomically reserved inside the existing order transaction; a failed transaction does not consume a use.
- A duplicate redemption is prevented by both a conditional transaction and a unique compound index.
- Coupons are archived, not physically deleted; order snapshots and usage records remain intact.

```mermaid
flowchart TD
  Host[Trusted request host] --> Resolve[Resolve current Store]
  Resolve --> Context[Tenant context storeId]
  Context --> A[Store A Coupon query]
  Context --> B[Store A CouponUsage query]
  Context -. filters out .-> Foreign[Store B records]
  Admin[Admin session + discounts permission] --> Context
  Customer[Customer session bound to store] --> Context
```

## 10. Testing and verification

The following targeted commands were executed against the local replica-set MongoDB:

```powershell
cd backend
node --test --test-reporter=spec test/couponService.test.js test/coupons.test.js
node --test --test-reporter=spec test/placeOrderPricing.test.js
```

The prior combined run passed **19/19 tests** (5 coupon calculation unit tests, 7 coupon API/lifecycle integration tests, and 7 existing order pricing integration tests). Brand targeting coverage was added afterward and still needs a full integration run when MongoDB has enough free disk space.

`node --check` passed for the new/modified backend JavaScript modules. `npm run build` in `frontend` completed successfully and included `/admin/coupons`. During the first integration run, MongoDB temporarily rejected index creation when free disk was below its 500 MB minimum; after the build finished and space was available, the coupon integration suite passed. No entire backend suite was run.

## 11. Deployment and known limitations

No packages were added. For environments where Mongoose `autoIndex` is disabled (as it is by default in production), apply declared tenant indexes through the repository's existing index migration procedure before enabling coupon traffic:

```powershell
cd backend
npm run migrate:indexes -- --apply
```

This project-wide migration applies declared tenant indexes; inspect its output and follow the deployment's normal database change process.

The existing card flow has no payment provider capture integration. Coupon usage is released when the existing payment status is marked failed/refunded or the order is cancelled/deleted. A future gateway integration should call those same order payment-status transitions on provider failure/refund. The storefront availability endpoint lists public active/in-date coupons, but checkout still requires the customer to enter a code; it does not auto-apply or stack coupons.

## 12. Workflow diagrams

### Admin creates and activates a coupon

```mermaid
flowchart LR
  Admin --> Page[Admin Coupons page]
  Page --> API[POST /api/coupons]
  API --> Guard[Admin auth + discounts permission]
  Guard --> Tenant[Current store context]
  Tenant --> Validate[Validate fields and target ownership]
  Validate --> DB[(Coupon collection)]
  Page --> Toggle[PATCH status / archive]
  Toggle --> DB
```

### Customer validates a code

```mermaid
flowchart TD
  Enter[Customer enters code] --> Auth[Customer auth + trusted tenant]
  Auth --> Cart[Reload products and variants]
  Cart --> Price[Shared checkout pricing: discounts/deals/bundles]
  Price --> Ship[Backend shipping quote]
  Ship --> Rules[Coupon dates, target, min, and usage checks]
  Rules -->|valid| Quote[Return calculated discount]
  Rules -->|invalid| Error[Return readable error]
```

### Order redemption

```mermaid
flowchart TD
  Submit[POST /orders with coupon_code] --> Reprice[Reprice and revalidate]
  Reprice --> Tx[MongoDB transaction]
  Tx --> Cap[Conditional usageCount increment]
  Cap --> Ledger[Create CouponUsage]
  Ledger --> Snapshot[Create Order snapshot and totals]
  Snapshot --> Commit[Commit order, stock, and payment state]
  Tx -->|business or database failure| Rollback[Rollback: no use consumed]
  Commit --> Outcome{Payment/order outcome}
  Outcome -->|failed/cancelled/refunded/deleted| Reverse[Mark usage reversed; decrement once]
  Outcome -->|successful| Keep[Keep redemption]
```

### Store isolation

```mermaid
flowchart LR
  ReqA[Store A host and session] --> CtxA[Trusted Store A tenant context]
  CtxA --> QueryA[Coupon and usage queries include Store A]
  ReqB[Store B host and session] --> CtxB[Trusted Store B tenant context]
  CtxB --> QueryB[Coupon and usage queries include Store B]
  CtxA -. cannot read or update .-> QueryB
```

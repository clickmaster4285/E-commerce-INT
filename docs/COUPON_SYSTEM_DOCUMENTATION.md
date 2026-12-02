# Coupon System Documentation

Coupons are store-scoped codes that can be applied during checkout. They remain separate from automatic discounts, deals, bundles, loyalty points, and referrals. A customer can apply one coupon to an order.

## Coupon configuration

`backend/models/Coupon.js` defines coupon configuration and store-local code indexes. Coupons support:

- Code, name, and optional description.
- Percentage, fixed amount, free shipping, or Buy X Get Y discounts.
- Minimum order amount and optional maximum discount.
- Product, category, or brand restrictions.
- Start and end dates, public/private visibility, and active/archived status.

The coupon collection does not track redemption counts or customer limits. Each order keeps its own coupon snapshot (`coupon_id`, code, name, type, and applied discount), so historical orders remain readable after a coupon changes.

## Backend routes

All routes are relative to the configured API prefix, normally `/api`.

| Method and endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /coupons` | Store admin + `discounts` permission | Create a coupon. |
| `GET /coupons` | Store admin + `discounts` permission | Search, filter, paginate, and return coupon totals. |
| `GET /coupons/:id` | Store admin + `discounts` permission | Read coupon details. |
| `PATCH /coupons/:id` | Store admin + `discounts` permission | Update validated coupon configuration. |
| `PATCH /coupons/:id/status` | Store admin + `discounts` permission | Activate or deactivate a coupon. |
| `DELETE /coupons/:id` | Store admin + `discounts` permission | Soft archive a coupon. |
| `GET /coupons/options/targets?type=products\|categories\|brands` | Store admin + `discounts` permission | Load eligible target options. |
| `POST /coupons/validate` | Authenticated store customer | Calculate a coupon against server-priced cart items. |
| `GET /coupons/storefront/available` | Public tenant request | List public, active, in-date coupons. |

The checkout validation request sends a coupon code, cart identifiers/quantities, and shipping method. The server loads store data, recalculates product prices and shipping, and returns eligibility details and the discount. Final order placement validates the coupon again. The saved order snapshot is used for order history; no separate coupon redemption collection is written.

## Discount rules

- **Percentage:** applies to the eligible, server-priced subtotal and may be capped by the maximum discount.
- **Fixed:** subtracts no more than the eligible subtotal.
- **Free shipping:** discounts the selected shipping quote, subject to the maximum discount if configured.
- **Buy X Get Y:** discounts the cheapest eligible units for each complete quantity group.
- **Targeting:** only selected products, categories, or brands are eligible.
- **Minimum order:** compares against the eligible merchandise subtotal.
- **One code:** coupons do not stack with other coupons. Automatic discounts/deals and loyalty rules remain separate.

## Admin and storefront

The admin page at `/admin/coupons` supports coupon creation, editing, search, status filtering, target selection, activation, details, and soft archiving. Checkout offers Apply and Remove controls, and the voucher storefront lists public coupons. Existing order details display the saved coupon code and discount.

## Tenant isolation

Coupon queries use the existing tenant scope resolved from the trusted store host. Admin routes require the `discounts` permission; coupon validation requires an authenticated customer. Client-supplied prices, discount amounts, and store identifiers are not authoritative.

## Database cleanup

Migration `002-remove-coupon-usage` removes `usageLimit`, `perCustomerLimit`, and `usageCount` from existing coupon documents and drops the legacy `couponusages` collection. Preview it with `node scripts/migrations/run.js`; apply it with `node scripts/migrations/run.js --apply` from `backend`.

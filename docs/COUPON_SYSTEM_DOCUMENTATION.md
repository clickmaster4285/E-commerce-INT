# Coupon System Documentation

Coupons are store-scoped codes that can be applied during checkout. They remain separate from automatic discounts, deals, bundles, loyalty points, and referrals. A customer can apply one coupon to an order.

## Coupon configuration

`backend/models/Coupon.js` defines coupon configuration and store-local code indexes. Coupons support:

- Code, name, and optional description.
- Percentage discounts only. The percentage is required and must be greater than 0 and no more than 100.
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

- **Percentage:** applies only to the eligible, server-priced merchandise subtotal, includes quantities, and may be capped by the maximum discount.
- **Targeting:** only selected products, categories, or brands are eligible.
- **Minimum order:** compares against the eligible merchandise subtotal only; shipping and tax are excluded.
- **Tax:** final tax is recalculated after the coupon discount, only for eligible discounted products.
- **One code:** coupons do not stack with other coupons. Automatic discounts/deals and loyalty rules remain separate.

## Admin and storefront

The admin page at `/admin/coupons` supports percentage-only coupon creation and editing, search, status filtering, target selection, activation, details, and soft archiving. Checkout revalidates the code when cart contents or quantities change, shows eligible subtotal and minimum-order progress, and lets customers inspect eligible and excluded products. Final order placement validates the coupon and pricing again. Existing order details display the saved coupon code and discount.

Existing coupons with a non-percentage discount type are retained as legacy records and are not available at checkout. They are not automatically converted because a fixed amount or Buy X Get Y offer has no unambiguous percentage equivalent. Historical coupons and order snapshots are preserved; change a legacy coupon only when an administrator can supply the intended percentage.

## Tenant isolation

Coupon queries use the existing tenant scope resolved from the trusted store host. Admin routes require the `discounts` permission; coupon validation requires an authenticated customer. Client-supplied prices, discount amounts, and store identifiers are not authoritative.

## Database cleanup

Migration `002-remove-coupon-usage` removes `usageLimit`, `perCustomerLimit`, and `usageCount` from existing coupon documents and drops the legacy `couponusages` collection. Preview it with `node scripts/migrations/run.js`; apply it with `node scripts/migrations/run.js --apply` from `backend`.

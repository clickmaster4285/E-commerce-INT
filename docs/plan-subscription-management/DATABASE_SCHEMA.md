# Database schema

## Reused structures

- `plans` / `Plan`: existing catalog document and collection.
- `stores` / `Store`: existing store record, `planId` reference and store-owned tenant boundary.
- `superadmin_activities` / `SuperAdminActivity`: existing operator audit log.
- Existing `Product`, `Employee`, `Order`, `ChatConversation`, `Lead`, `Quote`, and `Invoice` models are used for capped resource counts.

## Fields added

`Plan`: `publicDescription`, `trialDays`, `setupFee`, and `modules` (a map of existing admin module keys to `{ enabled, limit }`). Existing `limits`, `features`, price, currency, status, slug, and billing interval remain intact.

`Store`: optional embedded `subscription` snapshot with status, start/end dates, price/currency/billing interval snapshot, payment status, verification time, source, reference, internal notes, assignment timestamp and assigning Super Admin ID. The snapshot is optional so legacy stores with an assigned `planId` are not implicitly marked pending payment.

## Relationships and indexes

`Store.planId` continues to reference `Plan`. No new collection or index was added. Existing `plans` unique name/slug constraints and store plan index are retained.

## Migration

Mongoose adds fields without renaming or deleting stored fields. Legacy plans have no `modules` map; absent module entries retain backward-compatible access. Legacy stores have no subscription snapshot and retain prior lifecycle behavior until assigned through the new workflow. No backfill is required.

# API documentation

All routes are mounted below the configured API prefix and `/super-admin`; they require the existing Super Admin cookie/session except auth routes.

## Existing plan endpoints

- `GET /plans?status=&search=` — list plans, assigned store counts and plan catalog counts.
- `GET /plans/options?search=&limit=` — plan selectors.
- `POST /plans` — create a plan.
- `GET /plans/:id` — plan details and assigned store preview.
- `PATCH /plans/:id` — update existing plan fields, including `publicDescription`, `trialDays`, `setupFee`, `modules`.
- `PATCH /plans/:id/status` — activate/deactivate.
- `DELETE /plans/:id` — refuses deletion while any store references the plan.
- `GET /plans/:id/activity` — existing plan activity feed.

## Subscription endpoints

- `GET /subscriptions?search=&status=&page=&limit=` — current store snapshots with plan pricing and global counts, expiring-soon count, and verified recurring plan value by currency. Response: `{ success, data: { items, total, page, limit, pages, summary } }`.
- `GET /subscriptions/:id` — store owner, current plan/subscription snapshot, tenant-scoped resource usage, enabled modules, and the existing Super Admin activity timeline. `paymentHistory` is empty because no SaaS payment ledger exists.
- `POST /stores/:id/assign-plan` — body: `{ planId, startDate?, endDate?, status?, paymentStatus?, paymentVerified?, paymentReference?, internalNotes? }`. Free plans activate; paid plans default pending. Paid activation requires `paymentVerified: true` and a nonempty reference. Response contains the assigned plan and subscription snapshot.
- `PATCH /stores/:id/subscription` — `{ action: "suspend" | "reactivate" | "cancel" | "renew" | "extend" | "record_payment", ... }`. Renewal/payment recording requires operator verification and a reference for paid plans. Extend requires `days` (1–3650).

Errors use `{ success: false, message }`; validation and conflict responses use 400/409, missing records 404, and unexpected failures 500. Store admin API denial codes include `SUBSCRIPTION_INACTIVE`, `PLAN_MODULE_DISABLED`, and `PLAN_LIMIT_REACHED`.

Authentication and authorization: Super Admin session for these endpoints; store admin routes require the existing employee authentication and permission middleware plus plan checks. No new public subscription API is exposed.

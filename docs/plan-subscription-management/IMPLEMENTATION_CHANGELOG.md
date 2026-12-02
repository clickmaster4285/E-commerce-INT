# Implementation changelog

## Existing files changed

- Backend: `models/Plan.js`, `models/Store.js`, `controllers/superAdminController.js`, `controllers/storeController.js`, `controllers/productController.js`, `controllers/employeeController.js`, `controllers/chatController.js`, `controllers/leadController.js`, `controllers/quoteController.js`, `controllers/invoiceController.js`, `routes/superAdminRoutes.js`, `routes/storeRoutes.js`, `middleware/checkPermission.js`, `middleware/planFeature.js`, `middleware/resolveStore.js`, `utils/planLimits.js`, `services/orderService.js`, and `server.js`.
- Frontend: `components/superadmin/PlanForm.js`, `components/superadmin/Sidebar.js`, `components/superadmin/ui/Badge.js`, `components/adminComponents/Sidebar.js`, `app/admin/AdminLayoutClient.js`, `app/super-admin/(panel)/plans/page.js`, and `apis/superadmin/superAdminApi.js`.

## New files

- `backend/jobs/subscriptionExpiry.js`
- `backend/test/planSubscriptionManagement.test.js`
- `frontend/src/app/super-admin/(panel)/subscriptions/page.js`
- `frontend/src/app/super-admin/(panel)/subscriptions/[id]/page.js`
- This documentation set.

## Data model and API

Reused Plan, Store, Store.planId, SuperAdminActivity, existing resource models, store tenant isolation, employee roles and existing APIs. Added only fields to existing Plan and Store documents; no new database model, collection, or index was created. New APIs: `GET /super-admin/subscriptions`, `POST /super-admin/stores/:id/assign-plan`, and `PATCH /super-admin/stores/:id/subscription`.

## Implemented

Module selection and backend checks, sidebar filtering, direct route redirect, selected resource cap checks, free/paid assignment behavior, manual verified payment reference, lifecycle actions, subscription detail with tenant-scoped usage, audit timeline and leader-locked expiry processing.

## Known gaps

No SaaS gateway integration, invoice/refund ledger, automated billing/retry, full revenue reports, notifications, scheduled plan changes, or complete reporting dashboard. The module UI does not define CRUD-level capability flags. Counts are not atomically reserved under concurrent creation. End-date interval calculations use fixed day counts for recurring periods.

## Verification

Verification results are recorded in the task delivery report. This changelog must be updated if subsequent verification identifies limitations or additional edits.

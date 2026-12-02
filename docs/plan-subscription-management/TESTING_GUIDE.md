# Testing guide

Run the existing backend suite from `backend` with `npm test`; run the frontend lint/build from `frontend` with `npm run lint` and `npm run build`.

Manual checks:

1. Create a free plan with selected modules and capped resources; confirm saved data by reloading the plan.
2. Assign it to Store A; verify the subscription is active and enabled modules appear in the store sidebar.
3. Disable a module and confirm its admin API returns 403 `PLAN_MODULE_DISABLED` and direct page navigation redirects to Access denied.
4. Exercise each resource cap and verify over-limit creation is rejected; ensure staff counts employees, not customers.
5. Assign a paid plan to Store B; verify pending payment blocks protected admin access. Record a verified payment reference and verify activation.
6. Suspend/reactivate/cancel, renew, and extend a subscription. Check Super Admin activity entries.
7. Set an end date in the past, run `subscriptionExpiry.expireOnce()`, and verify state becomes expired while store data remains.
8. Compare requests from two store hosts to confirm tenant isolation.
9. Verify existing plans with missing module fields and stores without a subscription snapshot retain backward-compatible behavior.
10. Open a subscription detail page and verify counts and timeline entries belong only to that store.

The lifecycle, cap, and cross-store scenarios need integration testing against MongoDB and multiple tenant hosts. A full automated end-to-end suite is not included in this change.

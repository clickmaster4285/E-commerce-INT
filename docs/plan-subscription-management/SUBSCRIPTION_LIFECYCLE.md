# Subscription lifecycle

Supported states: `active`, `trial`, `pending_payment`, `expired`, `suspended`, and `cancelled`.

- **Active:** plan modules and caps apply. Free assignment becomes active immediately. A paid assignment requires a verified manual payment action.
- **Trial:** assignment is accepted only when the plan has trial days; trial end is calculated from the start date.
- **Pending payment:** protected store admin routes are blocked until payment is recorded.
- **Expiring:** expiry date is shown on the subscription list; a dedicated warning notification is not currently sent.
- **Expired:** a minute scheduler changes active/trial records whose end date passed to expired. Protected access is denied; data is retained.
- **Suspended:** protected routes and APIs are denied; administrator may reactivate when payment state allows.
- **Cancelled:** protected access is denied and history is preserved. Cancellation currently takes effect immediately.
- **Renewed:** the next period begins at the later of the current end date and today. Paid renewal requires a new operator-verified payment reference.

Intervals include weekly, biweekly, monthly, quarterly, semiannual, yearly, biennial, lifetime, one-time and custom. Fixed-duration intervals use day-based arithmetic for automatic end dates. Lifetime and one-time plans have no automatic end date. Custom billing requires an explicit end date when assigning.

Changes are audited in `SuperAdminActivity`. There is no scheduled plan-change queue, customer self-service portal, automatic charge retry or automated notification channel in this scope.
